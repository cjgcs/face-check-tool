package main

import (
	"bytes"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLocalStoreReadWriteAndAtomicReplace(t *testing.T) {
	dir := t.TempDir()
	store, err := resolveStore(dir)
	if err != nil {
		t.Fatalf("resolveStore failed: %v", err)
	}
	if store.Mode() != "custom-dir" {
		t.Fatalf("expected custom-dir mode, got %s", store.Mode())
	}

	// 初始不存在
	raw, exists, err := store.Read()
	if err != nil || exists || raw != nil {
		t.Fatalf("expected non-existent initial store, got exists=%v err=%v", exists, err)
	}

	// 写入中文规则 JSON
	payload1 := []byte(`{"version":1,"rules":[{"id":"r1","name":"安保月度5-25日考核"}]}`)
	if err := store.Write(payload1); err != nil {
		t.Fatalf("Write payload1 failed: %v", err)
	}

	raw, exists, err = store.Read()
	if err != nil || !exists {
		t.Fatalf("expected existing store after write, got exists=%v err=%v", exists, err)
	}
	if !strings.Contains(string(raw), "安保月度5-25日考核") {
		t.Fatalf("unexpected content: %s", string(raw))
	}

	// 覆盖写入，确认无临时文件残留
	payload2 := []byte(`{"version":1,"rules":[{"id":"r2","name":"工作日核查"}]}`)
	if err := store.Write(payload2); err != nil {
		t.Fatalf("Write payload2 failed: %v", err)
	}
	raw2, exists, err := store.Read()
	if err != nil || !exists || !strings.Contains(string(raw2), "工作日核查") {
		t.Fatalf("overwrite read failed: exists=%v err=%v data=%s", exists, err, string(raw2))
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("ReadDir failed: %v", err)
	}
	if len(entries) != 1 || entries[0].Name() != dataFileName {
		t.Fatalf("expected only %s in dir, got %d files", dataFileName, len(entries))
	}
}

func TestLocalStoreCorruptRecovery(t *testing.T) {
	dir := t.TempDir()
	store, err := resolveStore(dir)
	if err != nil {
		t.Fatalf("resolveStore failed: %v", err)
	}

	if err := os.WriteFile(store.FilePath(), []byte("{broken json"), 0644); err != nil {
		t.Fatalf("seed corrupt file failed: %v", err)
	}

	raw, exists, err := store.Read()
	if err != nil || exists || raw != nil {
		t.Fatalf("expected corrupt file to be quarantined cleanly, got exists=%v err=%v", exists, err)
	}

	// 原损坏文件应被重命名为 .corrupt.* 备份
	matches, _ := filepath.Glob(store.FilePath() + ".corrupt.*")
	if len(matches) != 1 {
		t.Fatalf("expected 1 corrupt backup file, got %d", len(matches))
	}
}

func TestHandleStorageHTTP(t *testing.T) {
	dir := t.TempDir()
	store, err := resolveStore(dir)
	if err != nil {
		t.Fatalf("resolveStore failed: %v", err)
	}

	// GET 空状态
	reqGet := httptest.NewRequest(http.MethodGet, "/api/storage", nil)
	recGet := httptest.NewRecorder()
	store.HandleStorage(recGet, reqGet)
	if recGet.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", recGet.Code)
	}
	var getResp storageGetResponse
	if err := json.Unmarshal(recGet.Body.Bytes(), &getResp); err != nil {
		t.Fatalf("unmarshal getResp failed: %v", err)
	}
	if !getResp.OK || getResp.Exists {
		t.Fatalf("expected ok=true exists=false, got %+v", getResp)
	}

	// POST 保存
	body := []byte(`{"version":1,"activeRuleId":"r1","rules":[{"id":"r1","name":"内网规则"}]}`)
	reqPost := httptest.NewRequest(http.MethodPost, "/api/storage", bytes.NewReader(body))
	recPost := httptest.NewRecorder()
	store.HandleStorage(recPost, reqPost)
	if recPost.Code != http.StatusOK {
		t.Fatalf("expected 200 on POST, got %d body=%s", recPost.Code, recPost.Body.String())
	}

	// 再次 GET 验证落盘成功
	reqGet2 := httptest.NewRequest(http.MethodGet, "/api/storage", nil)
	recGet2 := httptest.NewRecorder()
	store.HandleStorage(recGet2, reqGet2)
	var getResp2 storageGetResponse
	if err := json.Unmarshal(recGet2.Body.Bytes(), &getResp2); err != nil {
		t.Fatalf("unmarshal getResp2 failed: %v", err)
	}
	if !getResp2.OK || !getResp2.Exists || !strings.Contains(string(getResp2.Data), "内网规则") {
		t.Fatalf("expected persisted rule in GET response, got %+v", getResp2)
	}
}

func TestListenPreferredPort(t *testing.T) {
	ln, err := listenPreferredPort(0)
	if err != nil {
		t.Fatalf("listenPreferredPort(0) failed: %v", err)
	}
	defer ln.Close()
	addr, ok := ln.Addr().(*net.TCPAddr)
	if !ok || addr.Port <= 0 {
		t.Fatalf("expected valid TCP port, got %v", ln.Addr())
	}
}
