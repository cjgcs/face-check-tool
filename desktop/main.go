package main

import (
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

//go:embed all:webdist
var embeddedFiles embed.FS

func main() {
	port := flag.Int("port", 0, "指定本机监听端口（默认 0 为自动分配空闲端口）")
	noBrowser := flag.Bool("no-browser", false, "仅启动本地服务，不自动打开浏览器")
	flag.Parse()

	// 修复 Windows 7 注册表可能将 .js/.css/.svg 识别为 text/plain 导致浏览器拒绝加载的问题
	_ = mime.AddExtensionType(".js", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".mjs", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".css", "text/css; charset=utf-8")
	_ = mime.AddExtensionType(".svg", "image/svg+xml")
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")

	subFS, err := fs.Sub(embeddedFiles, "webdist")
	if err != nil {
		log.Fatalf("加载内嵌前端资源失败: %v", err)
	}

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("监听端口失败 (%s): %v", addr, err)
	}
	actualPort := listener.Addr().(*net.TCPAddr).Port
	url := fmt.Sprintf("http://127.0.0.1:%d/", actualPort)

	fileServer := http.FileServer(http.FS(subFS))
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"ok":true,"mode":"desktop-win7"}`))
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// 强制校正静态资源 MIME，彻底兼容 Windows 7 旧系统注册表
		ext := strings.ToLower(filepath.Ext(r.URL.Path))
		switch ext {
		case ".js", ".mjs":
			w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".svg":
			w.Header().Set("Content-Type", "image/svg+xml")
		case ".html", "":
			w.Header().Set("Cache-Control", "no-cache")
		}
		fileServer.ServeHTTP(w, r)
	})

	server := &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}

	fmt.Println("============================================================")
	fmt.Println("   刷脸门禁数据清洗与核查工具 (Windows 绿色离线版)")
	fmt.Println("============================================================")
	fmt.Printf("  本地访问地址: %s\n", url)
	fmt.Println("  隐私保护说明: 所有 Excel 解析与 Word 生成均在本机离线完成，")
	fmt.Println("                不会向任何外部服务器上传您的数据。")
	fmt.Println("  操作提示    : 若浏览器未自动弹出，请手动复制上方地址打开。")
	fmt.Println("                使用完毕后直接关闭本窗口即可退出。")
	fmt.Println("============================================================")

	go func() {
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Printf("本地服务异常退出: %v", err)
		}
	}()

	if !*noBrowser {
		time.Sleep(250 * time.Millisecond)
		openBrowser(url)
	}

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	<-sigCh
	fmt.Println("\n正在关闭本地服务...")
}

func openBrowser(targetURL string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		// rundll32 在 Win7/Win10/Win11 下均可稳定拉起默认浏览器且不闪黑框
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", targetURL)
	case "darwin":
		cmd = exec.Command("open", targetURL)
	default:
		cmd = exec.Command("xdg-open", targetURL)
	}
	_ = cmd.Start()
}
