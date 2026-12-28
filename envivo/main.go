// EnVivo: zócalos y logos para OBS. Un solo ejecutable, sin dependencias.
package main

import (
	"crypto/rand"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

const port = "8765"

type Live struct {
	OnAir string `json:"onAir"`
	Seq   int    `json:"seq"`
	Logos bool   `json:"logos"`
	// extras al aire
	Clock  bool   `json:"clock"`
	Ticker bool   `json:"ticker"`
	Badge  bool   `json:"badge"`
	Social bool   `json:"social"`
	Call   Call   `json:"call"`
	Video  Video  `json:"video"`
	Screen Screen `json:"screen"`
	Photo  Photo  `json:"photo"`
	// botonera y escaleta
	Sounds []Sound         `json:"sounds"`
	Sfx    Sfx             `json:"sfx"`
	Moment string          `json:"moment"`
	Step   string          `json:"step"`
	Passed map[string]bool `json:"passed"`
	Check  Check           `json:"check"`
	Lite   bool            `json:"lite"`
	held   string          // zócalo sacado mientras hay video
}

type State struct {
	Rev      int              `json:"rev"`
	Active   string           `json:"active"`
	Profiles []map[string]any `json:"profiles"`
}

var (
	mu       sync.Mutex
	state    State
	live     = Live{Logos: true, Call: newCall(), Screen: Screen{Music: true, Volume: 60}, Photo: Photo{Auto: true, Secs: 8, Fit: "entera"}, Sfx: Sfx{Vol: 80}, Passed: map[string]bool{}}
	clients  = map[chan []byte]bool{} // true = conectado desde esta PC
	dataDir  string
	pin      string
	timer    *time.Timer
	fails    int
	failFrom time.Time
)

func snapshot(local bool) []byte {
	s := state
	if !local {
		s.Profiles = publicProfiles(s.Profiles)
	}
	b, _ := json.Marshal(map[string]any{"state": s, "live": live})
	return b
}

// se llama con mu tomado
func broadcast() {
	full, public := snapshot(true), snapshot(false)
	for c, local := range clients {
		b := public
		if local {
			b = full
		}
		select {
		case <-c:
		default:
		}
		c <- b
	}
}

func save() error {
	b, err := json.MarshalIndent(state, "", " ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(dataDir, "datos.tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(dataDir, "datos.json"))
}

func thirds() []map[string]any {
	for _, p := range state.Profiles {
		if p["id"] == state.Active {
			list, _ := p["thirds"].([]any)
			out := []map[string]any{}
			for _, t := range list {
				if m, ok := t.(map[string]any); ok {
					out = append(out, m)
				}
			}
			return out
		}
	}
	return nil
}

// Act maneja lo que sale al aire: desde el panel, el celular o los atajos.
func act(action, id string, index int, value ...int) {
	mu.Lock()
	defer mu.Unlock()
	v := -1
	if len(value) > 0 {
		v = value[0]
	}
	if callAct(action, id, v) {
		if action == "guest" && isSlot(id) {
			guestThird(id)
		}
		broadcast()
		return
	}
	var target map[string]any
	for i, t := range thirds() {
		if (id != "" && t["id"] == id) || (id == "" && i == index) {
			target = t
		}
	}
	if screenAct(action, id, "", "", v) || programAct(action, id, v) {
		return
	}
	switch action {
	case "video-layout":
		if id == "lado" || id == "mitades" || id == "chico" || id == "grande" {
			live.Video.Layout = id
			broadcast()
		}
		return
	case "video-frame":
		live.Video.Frame = !live.Video.Frame
		broadcast()
		return
	case "video-off", "video-end":
		if action == "video-end" && (v != live.Video.Seq || live.Video.Loop) {
			return
		}
		videoOff()
		broadcast()
		return
	case "hide":
		setThird("")
	case "logos", "clock", "ticker", "badge", "social":
		flag := elements()[action]
		*flag = !*flag
	case "show", "toggle":
		if target == nil {
			return
		}
		tid, _ := target["id"].(string)
		if action == "toggle" && live.OnAir == tid {
			tid = ""
		}
		setThird(tid)
	default:
		return
	}
	broadcast()
}

func isLocal(r *http.Request) bool {
	h, _, err := net.SplitHostPort(r.RemoteAddr)
	return err == nil && net.ParseIP(h).IsLoopback()
}

func authorized(r *http.Request) bool {
	c, err := r.Cookie("pin")
	return isLocal(r) || (err == nil && c.Value == pin)
}

func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Solo se acepta "localhost" o una IP: evita que una web externa use un dominio para llegar acá.
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host != "localhost" && net.ParseIP(host) == nil {
			if !isLocal(r) {
				visit(r, "rechazado: entró por nombre; usá la dirección con números", 0)
			}
			http.Error(w, "host no permitido", 403)
			return
		}
		if o := r.Header.Get("Origin"); o != "" && r.Method != "GET" {
			if u, err := url.Parse(o); err != nil || u.Host != r.Host {
				http.Error(w, "origen no permitido", 403)
				return
			}
		}
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src https://vdo.ninja https://www.youtube.com https://www.tiktok.com https://www.instagram.com; connect-src 'self'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		p := r.URL.Path
		open := p == "/remote" || p == "/remote.js" || p == "/live.js" || p == "/common.js" || p == "/style.css" || p == "/api/login"
		if !isLocal(r) {
			switch {
			case p == "/remote":
				visit(r, "abrió la página del control", 0)
			case p == "/events" && authorized(r):
				visit(r, "conectado", 1)
				defer visit(r, "", -1)
			case p == "/events":
				visit(r, "esperando que ponga el PIN", 0)
			default:
				visit(r, "", 0)
			}
			if p == "/" || p == "/panel" { // quien entra desde el celular va directo al control
				http.Redirect(w, r, "/remote", 302)
				return
			}
			remoteOK := open || p == "/events" || p == "/api/live"
			if !remoteOK || (!open && !authorized(r)) {
				http.Error(w, "no autorizado", 403)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func events(w http.ResponseWriter, r *http.Request) {
	f, ok := w.(http.Flusher)
	if !ok {
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	c := make(chan []byte, 1)
	mu.Lock()
	live.Sounds, live.Check = soundList(), readCheck() // por si cambiaron los archivos
	clients[c] = isLocal(r)
	c <- snapshot(isLocal(r))
	mu.Unlock()
	defer func() { mu.Lock(); delete(clients, c); mu.Unlock() }()
	keep := time.NewTicker(20 * time.Second)
	defer keep.Stop()
	for {
		select {
		case b := <-c:
			fmt.Fprintf(w, "data: %s\n\n", b)
		case <-keep.C:
			fmt.Fprint(w, ": ok\n\n")
		case <-r.Context().Done():
			return
		}
		f.Flush()
	}
}

func putState(w http.ResponseWriter, r *http.Request) {
	var in State
	if r.Method != "PUT" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20)).Decode(&in) != nil || len(in.Profiles) == 0 {
		http.Error(w, "datos inválidos", 400)
		return
	}
	mu.Lock()
	defer mu.Unlock()
	if in.Rev != state.Rev {
		http.Error(w, "otra ventana guardó antes", 409)
		return
	}
	if in.Active != state.Active {
		live.OnAir = ""
		live.Seq++
	}
	in.Rev++
	state = in
	if err := save(); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	broadcast()
	json.NewEncoder(w).Encode(map[string]int{"rev": state.Rev})
}

func liveAPI(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action, ID string
		Value      int
		Line       int
		Text       string
		Loop, Mute bool
		HideThird  bool
		Sub        string
	}
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<12)).Decode(&in) != nil {
		http.Error(w, "pedido inválido", 400)
		return
	}
	if in.Action == "text" {
		if err := setText(in.ID, in.Line, in.Text); err != nil {
			http.Error(w, err.Error(), 400)
		}
		return
	}
	var err error
	switch in.Action {
	case "screen":
		mu.Lock()
		screenAct("screen", in.ID, in.Text, in.Sub, in.Value)
		mu.Unlock()
	case "ticker-text":
		err = setTicker(in.Text)
	case "video":
		err = videoOn(in.Text, in.Loop, in.Mute, in.HideThird)
	case "video-play":
		err = videoClick()
	default:
		act(in.Action, in.ID, -1, in.Value)
	}
	if err != nil {
		http.Error(w, err.Error(), 400)
	}
}

// setText es lo único del diseño que se puede cambiar desde el celular: el texto de una línea de zócalo.
func setText(id string, line int, text string) error {
	if r := []rune(text); len(r) > 200 {
		text = string(r[:200])
	}
	mu.Lock()
	defer mu.Unlock()
	for _, t := range thirds() {
		if t["id"] != id {
			continue
		}
		lines, _ := t["lines"].([]any)
		if line < 0 || line >= len(lines) {
			break
		}
		l, ok := lines[line].(map[string]any)
		if !ok {
			break
		}
		if l["text"] == text {
			return nil
		}
		l["text"] = text
		state.Rev++
		if err := save(); err != nil {
			return err
		}
		broadcast()
		return nil
	}
	return errors.New("no existe esa línea")
}

func login(w http.ResponseWriter, r *http.Request) {
	mu.Lock()
	defer mu.Unlock()
	if time.Since(failFrom) > time.Minute {
		fails, failFrom = 0, time.Now()
	}
	if fails >= 10 {
		http.Error(w, "demasiados intentos, esperá un minuto", 429)
		return
	}
	var in struct{ Pin string }
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 256)).Decode(&in)
	if r.Method != "POST" || in.Pin != pin {
		fails++
		if !isLocal(r) {
			visit(r, "puso un PIN incorrecto", 0)
		}
		http.Error(w, "PIN incorrecto", 403)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: "pin", Value: pin, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: 86400 * 30})
}

var imageExt = map[string]bool{".svg": true, ".png": true, ".jpg": true, ".jpeg": true, ".webp": true, ".mp4": true, ".webm": true}

func upload(w http.ResponseWriter, r *http.Request) {
	ext := strings.ToLower(filepath.Ext(r.URL.Query().Get("name")))
	if r.Method != "POST" || !imageExt[ext] {
		http.Error(w, "usá SVG, PNG, JPG, WebP, MP4 o WebM", 400)
		return
	}
	limit := int64(8 << 20)
	if ext == ".mp4" || ext == ".webm" { // fondos animados propios
		limit = 100 << 20
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		http.Error(w, "archivo demasiado grande (8 MB las imágenes, 100 MB los videos)", 400)
		return
	}
	n, _ := rand.Int(rand.Reader, big.NewInt(1<<62))
	name := fmt.Sprintf("%x%s", n, ext)
	if err := os.WriteFile(filepath.Join(dataDir, "media", name), b, 0o600); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"url": "/media/" + name})
}

func lanURLs() []string {
	home, other := []string{}, []string{}
	ifaces, _ := net.Interfaces()
	for _, i := range ifaces {
		if i.Flags&net.FlagUp == 0 || virtualAdapter(i.Name) {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			if n, ok := a.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
				url := "http://" + n.IP.String() + ":" + port + "/remote"
				if n.IP.To4()[0] == 192 {
					home = append(home, url)
				} else {
					other = append(other, url)
				}
			}
		}
	}
	return append(home, other...) // primero las direcciones típicas de un wifi de casa
}

// Las máquinas virtuales y emuladores crean redes que el celular no puede alcanzar.
func virtualAdapter(name string) bool {
	name = strings.ToLower(name)
	for _, s := range []string{"virtual", "vethernet", "vmware", "vbox", "mumu", "wsl", "hyper-v", "docker", "loopback"} {
		if strings.Contains(name, s) {
			return true
		}
	}
	return false
}

func loadPin() string {
	f := filepath.Join(dataDir, "pin.txt")
	if b, err := os.ReadFile(f); err == nil && len(strings.TrimSpace(string(b))) == 6 {
		return strings.TrimSpace(string(b))
	}
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		panic(err)
	}
	p := fmt.Sprintf("%06d", n)
	os.WriteFile(f, []byte(p), 0o600)
	return p
}

func main() {
	exe, _ := os.Executable()
	appData, _ := os.UserConfigDir()
	dataDir = chooseDataDir(runtime.GOOS, filepath.Dir(exe), appData, os.Getenv("ENVIVO_DATOS"))
	for _, d := range []string{"media", "fonts"} {
		if err := os.MkdirAll(filepath.Join(dataDir, d), 0o700); err != nil {
			fmt.Println("No puedo escribir en", dataDir, "-", err)
			time.Sleep(20 * time.Second)
			return
		}
	}
	pin = loadPin()
	for _, f := range []string{"camara.json", "llamada.json", "clic.json"} { // al abrir no hay videollamada
		os.Remove(filepath.Join(dataDir, f))
	}
	loadFolders()
	loadProgram()
	writeMute(false) // si se cerró con la pantalla puesta, los micrófonos vuelven
	if b, err := os.ReadFile(filepath.Join(dataDir, "datos.json")); err == nil {
		if err := json.Unmarshal(b, &state); err != nil {
			fmt.Println("datos.json está dañado, no lo toco:", err)
			time.Sleep(20 * time.Second)
			return
		}
		// Copia de la configuración tal como estaba al abrir, por si hay que volver atrás.
		os.WriteFile(filepath.Join(dataDir, "datos.anterior.json"), b, 0o600)
	}

	web, _ := fs.Sub(webFS, "web")
	static := http.FileServer(http.FS(web))
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			http.Redirect(w, r, "/panel", 302)
			return
		case "/panel", "/overlay", "/remote", "/video":
			r.URL.Path += ".html"
		}
		static.ServeHTTP(w, r)
	})
	mux.HandleFunc("/events", events)
	mux.HandleFunc("/api/state", putState)
	mux.HandleFunc("/api/live", liveAPI)
	mux.HandleFunc("/api/login", login)
	mux.HandleFunc("/api/presence", presence)
	mux.HandleFunc("/api/camera", camera)
	mux.HandleFunc("/api/call", hostCall)
	mux.HandleFunc("/api/upload", upload)
	mux.HandleFunc("/api/folders", mediaAPI)
	mux.HandleFunc("/folder/", folderFile)
	mux.HandleFunc("/api/info", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"pin": pin, "urls": lanURLs(), "cameras": cameraList(), "mics": micList(), "oncall": onCall(), "callstate": readDevices().Llamada, "visitors": visitorList()})
	})
	fontRoutes(mux)
	extraRoutes(mux)
	mux.Handle("/media/", http.StripPrefix("/media/", http.FileServer(http.Dir(filepath.Join(dataDir, "media")))))

	quiet := len(os.Args) > 1 && os.Args[1] == "--sin-navegador"
	ln, err := net.Listen("tcp", ":"+port)
	if err != nil {
		if quiet { // ya estaba abierto: OBS lo volvió a lanzar
			return
		}
		openBrowser("http://localhost:" + port + "/panel")
		fmt.Println("No pude abrir el puerto", port, "- ¿ya está abierto EnVivo?", err)
		time.Sleep(20 * time.Second)
		return
	}
	go hotkeys()
	go watchPresence()
	go watchChecks()
	panel := "http://localhost:" + port + "/panel"
	fmt.Println("EnVivo está funcionando. No cierres esta ventana mientras transmitís.")
	fmt.Println("Panel:   ", panel)
	fmt.Println("Celular: ", strings.Join(lanURLs(), "  "), " PIN:", pin)
	if !quiet {
		openBrowser(panel)
	}
	srv := &http.Server{Handler: guard(mux), ReadHeaderTimeout: 10 * time.Second}
	fmt.Println(srv.Serve(ln))
}

func openBrowser(url string) {
	if runtime.GOOS == "windows" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	}
}

// chooseDataDir hace que la configuración sea una sola, se abra como se abra el programa:
// en Windows es siempre la carpeta de CuervoStream en AppData, que no se pierde al actualizar.
func chooseDataDir(goos, exeDir, appData, env string) string {
	if env != "" {
		return env
	}
	local := filepath.Join(exeDir, "datos")
	if goos != "windows" || appData == "" {
		return local
	}
	dir := filepath.Join(appData, "cuervostream", "plugin_config", "cuervostream", "datos")
	// Si solo había una configuración suelta al lado del .exe, se la trae (sin pisar nada).
	if _, err := os.Stat(filepath.Join(dir, "datos.json")); errors.Is(err, fs.ErrNotExist) {
		if _, err := os.Stat(filepath.Join(local, "datos.json")); err == nil {
			copyDir(local, dir)
		}
	}
	return dir
}

func copyDir(from, to string) {
	filepath.WalkDir(from, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(from, path)
		dest := filepath.Join(to, rel)
		if d.IsDir() {
			return os.MkdirAll(dest, 0o700)
		}
		if b, err := os.ReadFile(path); err == nil {
			if _, err := os.Stat(dest); errors.Is(err, fs.ErrNotExist) {
				os.WriteFile(dest, b, 0o600)
			}
		}
		return nil
	})
}

func micList() any {
	if m := readDevices().Microfonos; m != nil {
		return m
	}
	return []string{}
}
