package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	dataFileName    = "face-check-data.json"
	maxStorageBytes = 10 << 20 // 10 MB 上限，防止异常大文件写入
)

// LocalStore 管理 Windows 离线便携版的本地 JSON 持久化文件。
// 优先落在 .exe 同级目录（便携随目录拷走），若目录只读则自动降级至 %APPDATA%\FaceCheckTool。
type LocalStore struct {
	mu       sync.Mutex
	filePath string
	mode     string // "exe-dir" | "custom-dir" | "appdata" | "temp-dir"
}

type storageGetResponse struct {
	OK          bool            `json:"ok"`
	StorageMode string          `json:"storageMode"`
	DataPath    string          `json:"dataPath"`
	Exists      bool            `json:"exists"`
	Data        json.RawMessage `json:"data,omitempty"`
	Error       string          `json:"error,omitempty"`
}

type storageSaveResponse struct {
	OK          bool   `json:"ok"`
	StorageMode string `json:"storageMode"`
	DataPath    string `json:"dataPath"`
	SavedAt     string `json:"savedAt,omitempty"`
	Error       string `json:"error,omitempty"`
}

func isDirWritable(dir string) bool {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return false
	}
	f, err := os.CreateTemp(dir, ".facecheck-write-test-*")
	if err != nil {
		return false
	}
	name := f.Name()
	_ = f.Close()
	_ = os.Remove(name)
	return true
}

func resolveExecutableDir() string {
	exePath, err := os.Executable()
	if err != nil || exePath == "" {
		return ""
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil && resolved != "" {
		exePath = resolved
	}
	return filepath.Dir(exePath)
}

func resolveStore(customDir string) (*LocalStore, error) {
	if customDir != "" {
		absDir, err := filepath.Abs(customDir)
		if err != nil {
			absDir = customDir
		}
		if !isDirWritable(absDir) {
			return nil, fmt.Errorf("指定的数据目录不可写: %s", absDir)
		}
		return &LocalStore{
			filePath: filepath.Join(absDir, dataFileName),
			mode:     "custom-dir",
		}, nil
	}

	// 1. 优先保存在 .exe 同级目录，便于内网多台电脑随文件夹/U盘携带
	if exeDir := resolveExecutableDir(); exeDir != "" && isDirWritable(exeDir) {
		return &LocalStore{
			filePath: filepath.Join(exeDir, dataFileName),
			mode:     "exe-dir",
		}, nil
	}

	// 2. 若程序位于只读目录（如 Program Files / 只读光盘或受限目录），降级至用户配置目录 (%APPDATA%)
	if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
		appDir := filepath.Join(cfgDir, "FaceCheckTool")
		if isDirWritable(appDir) {
			return &LocalStore{
				filePath: filepath.Join(appDir, dataFileName),
				mode:     "appdata",
			}, nil
		}
	}

	// 3. 兜底临时目录
	tmpDir := filepath.Join(os.TempDir(), "FaceCheckTool")
	if isDirWritable(tmpDir) {
		return &LocalStore{
			filePath: filepath.Join(tmpDir, dataFileName),
			mode:     "temp-dir",
		}, nil
	}

	return nil, errors.New("未找到可写的本地数据存储目录")
}

func (s *LocalStore) Mode() string {
	return s.mode
}

func (s *LocalStore) FilePath() string {
	return s.filePath
}

func (s *LocalStore) Read() (json.RawMessage, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	raw, err := os.ReadFile(s.filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, false, nil
		}
		return nil, false, err
	}

	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, false, nil
	}

	// 若历史文件因意外断电损坏，自动隔离备份并回退默认状态，避免程序无法启动
	if !json.Valid(trimmed) {
		corruptPath := fmt.Sprintf("%s.corrupt.%s", s.filePath, time.Now().Format("20060102-150405"))
		_ = os.Rename(s.filePath, corruptPath)
		return nil, false, nil
	}

	return json.RawMessage(trimmed), true, nil
}

func (s *LocalStore) Write(raw []byte) error {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return errors.New("空的数据内容")
	}
	if len(trimmed) > maxStorageBytes {
		return fmt.Errorf("数据大小超过上限 (%d 字节)", maxStorageBytes)
	}
	if !json.Valid(trimmed) {
		return errors.New("无效的 JSON 数据")
	}

	// 格式化缩进保存，方便内网用户直接查看或手工备份
	var pretty bytes.Buffer
	if err := json.Indent(&pretty, trimmed, "", "  "); err == nil {
		trimmed = pretty.Bytes()
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	dir := filepath.Dir(s.filePath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	// 原子写入：先写入同目录临时文件 -> Sync 刷盘 -> Rename 替换目标文件，防止断电损坏
	tmpFile, err := os.CreateTemp(dir, ".face-check-data-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmpFile.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	if _, err := tmpFile.Write(trimmed); err != nil {
		_ = tmpFile.Close()
		return err
	}
	if err := tmpFile.Sync(); err != nil {
		_ = tmpFile.Close()
		return err
	}
	if err := tmpFile.Close(); err != nil {
		return err
	}

	// Windows 环境下防杀毒软件短暂占用导致 Rename 偶发失败，做最多 3 次短暂重试
	var renameErr error
	for attempt := 0; attempt < 3; attempt++ {
		renameErr = os.Rename(tmpPath, s.filePath)
		if renameErr == nil {
			cleanupTmp = false
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}

	// 最后回退：若旧系统 Rename 无法覆盖已存在目标，先备份再替换
	backupPath := s.filePath + ".bak.tmp"
	_ = os.Remove(backupPath)
	if _, statErr := os.Stat(s.filePath); statErr == nil {
		if err := os.Rename(s.filePath, backupPath); err == nil {
			if err2 := os.Rename(tmpPath, s.filePath); err2 == nil {
				_ = os.Remove(backupPath)
				cleanupTmp = false
				return nil
			}
			// 恢复原文件
			_ = os.Rename(backupPath, s.filePath)
		}
	}

	return renameErr
}

func writeJSON(w http.ResponseWriter, status int, payload interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *LocalStore) HandleStorage(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		data, exists, err := s.Read()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, storageGetResponse{
				OK:          false,
				StorageMode: s.mode,
				DataPath:    s.filePath,
				Error:       err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusOK, storageGetResponse{
			OK:          true,
			StorageMode: s.mode,
			DataPath:    s.filePath,
			Exists:      exists,
			Data:        data,
		})

	case http.MethodPost, http.MethodPut:
		body, err := io.ReadAll(io.LimitReader(r.Body, maxStorageBytes+1))
		if err != nil {
			writeJSON(w, http.StatusBadRequest, storageSaveResponse{
				OK:          false,
				StorageMode: s.mode,
				DataPath:    s.filePath,
				Error:       "读取请求体失败: " + err.Error(),
			})
			return
		}
		if len(body) > maxStorageBytes {
			writeJSON(w, http.StatusRequestEntityTooLarge, storageSaveResponse{
				OK:          false,
				StorageMode: s.mode,
				DataPath:    s.filePath,
				Error:       "规则数据体积超出 10MB 限制",
			})
			return
		}
		if err := s.Write(body); err != nil {
			writeJSON(w, http.StatusBadRequest, storageSaveResponse{
				OK:          false,
				StorageMode: s.mode,
				DataPath:    s.filePath,
				Error:       err.Error(),
			})
			return
		}
		writeJSON(w, http.StatusOK, storageSaveResponse{
			OK:          true,
			StorageMode: s.mode,
			DataPath:    s.filePath,
			SavedAt:     time.Now().Format("2006-01-02 15:04:05"),
		})

	default:
		w.Header().Set("Allow", "GET, POST, PUT")
		writeJSON(w, http.StatusMethodNotAllowed, storageSaveResponse{
			OK:    false,
			Error: "仅支持 GET / POST / PUT 请求",
		})
	}
}
