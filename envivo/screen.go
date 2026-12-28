package main

// Pantalla de previa, pausa y cierre, con música e imágenes tomadas de carpetas de la PC.

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type Screen struct {
	On       bool   `json:"on"`
	Preset   string `json:"preset"`
	Title    string `json:"title"`
	Sub      string `json:"sub"`
	Until    int64  `json:"until"` // fin de la cuenta regresiva (ms), 0 = sin cuenta
	Seq      int    `json:"seq"`
	Music    bool   `json:"music"`
	Volume   int    `json:"volume"`
	Track    int    `json:"track"`
	TrackSeq int    `json:"trackSeq"`
	Song     string `json:"song"` // archivo que suena
}

type Photo struct {
	Index int    `json:"index"`
	Count int    `json:"count"`
	File  string `json:"file"`
	Auto  bool   `json:"auto"`
	Secs  int    `json:"secs"`
	Fit   string `json:"fit"` // entera, llenar
}

var (
	folders   = map[string]string{} // "music", "images" y "sounds"
	photoNext *time.Timer
	mediaExts = map[string]map[string]bool{
		"music":  {".mp3": true, ".m4a": true, ".aac": true, ".ogg": true, ".opus": true, ".wav": true, ".flac": true},
		"sounds": {".mp3": true, ".m4a": true, ".aac": true, ".ogg": true, ".opus": true, ".wav": true, ".flac": true},
		"images": {".png": true, ".jpg": true, ".jpeg": true, ".webp": true, ".gif": true},
	}
)

func loadFolders() {
	b, _ := os.ReadFile(filepath.Join(dataDir, "carpetas.json"))
	json.Unmarshal(b, &folders)
}

// La columna en curso puede traer su propia carpeta de imágenes.
func folderOf(kind string) string {
	if kind == "images" && columnImages != "" {
		return columnImages
	}
	return folders[kind]
}

// Cada archivo se pide con su carpeta en la dirección, para que no se mezclen dos con el mismo nombre.
func folderURL(kind, name string) string {
	return "/folder/" + kind + "/" + url.PathEscape(name)
}

// Los archivos de la carpeta, en orden alfabético.
func mediaList(kind string) []string {
	out := []string{}
	if folderOf(kind) == "" {
		return out
	}
	entries, _ := os.ReadDir(folderOf(kind))
	for _, e := range entries {
		if !e.IsDir() && mediaExts[kind][strings.ToLower(filepath.Ext(e.Name()))] {
			out = append(out, e.Name())
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i]) < strings.ToLower(out[j]) })
	return out
}

// Deja el índice dentro de la lista y anota qué archivo toca. Se llama con mu tomado.
func pick(list []string, index int) (int, string) {
	if len(list) == 0 {
		return 0, ""
	}
	index = ((index % len(list)) + len(list)) % len(list)
	return index, list[index]
}

func setTrack(index int) {
	s := &live.Screen
	s.Track, s.Song = pick(mediaList("music"), index)
	s.TrackSeq++
}

func setPhoto(index int) {
	p := &live.Photo
	list := mediaList("images")
	p.Count = len(list)
	p.Index, p.File = pick(list, index)
}

// Las imágenes pasan solas mientras se ven (en pantalla partida o dentro de la pantalla). Se llama con mu tomado.
func schedulePhoto() {
	if photoNext != nil {
		photoNext.Stop()
		photoNext = nil
	}
	seen := live.Screen.On || (live.Video.On && live.Video.Kind == "foto")
	if !seen || !live.Photo.Auto || live.Photo.Count < 2 {
		return
	}
	photoNext = time.AfterFunc(time.Duration(live.Photo.Secs)*time.Second, func() {
		mu.Lock()
		defer mu.Unlock()
		setPhoto(live.Photo.Index + 1)
		schedulePhoto()
		broadcast()
	})
}

// El módulo de CuervoStream silencia los micrófonos mientras la pantalla está al aire.
func writeMute(on bool) { writeJSON("silencio.json", map[string]any{"on": on}) }

// se llama con mu tomado; devuelve false si no era una acción de pantalla o imágenes
func screenAct(action, id, title, sub string, value int) bool {
	s, p := &live.Screen, &live.Photo
	clip := func(t string) string {
		if r := []rune(t); len(r) > 160 {
			return string(r[:160])
		}
		return t
	}
	switch action {
	case "screen":
		if !s.On {
			if live.Video.On && live.Video.Kind != "foto" {
				videoOff() // que el sonido del video no se mezcle con la música
			}
			setTrack(s.Track)
			setPhoto(p.Index)
			writeMute(true)
			s.Until = 0
		}
		s.On, s.Preset, s.Title, s.Sub, s.Seq = true, id, clip(title), clip(sub), s.Seq+1
		if value == 0 {
			s.Until = 0
		} else if value > 0 && value <= 600 { // -1 deja la cuenta como estaba
			s.Until = time.Now().Add(time.Duration(value) * time.Minute).UnixMilli()
		}
	case "screen-off":
		if s.On {
			s.On = false
			writeMute(false)
		}
	case "music":
		s.Music = !s.Music
	case "music-next":
		setTrack(s.Track + 1)
	case "music-prev":
		setTrack(s.Track - 1)
	case "music-end": // avisa la fuente que suena; si ya se cambió de tema, se ignora
		if value != s.TrackSeq {
			return true
		}
		setTrack(s.Track + 1)
	case "music-vol":
		if value >= 0 && value <= 100 {
			s.Volume = value
		}
	case "photos":
		if live.Video.On && live.Video.Kind == "foto" {
			videoOff()
		} else {
			videoOff()
			setPhoto(p.Index)
			live.Video = Video{On: true, Kind: "foto", Layout: live.Video.Layout, Frame: live.Video.Frame, Seq: live.Video.Seq + 1}
		}
	case "photo-next":
		setPhoto(p.Index + 1)
	case "photo-prev":
		setPhoto(p.Index - 1)
	case "photo-auto":
		p.Auto = !p.Auto
	case "photo-secs":
		if value >= 2 && value <= 600 {
			p.Secs = value
		}
	case "photo-fit":
		if p.Fit == "llenar" {
			p.Fit = "entera"
		} else {
			p.Fit = "llenar"
		}
	default:
		return false
	}
	schedulePhoto()
	broadcast()
	return true
}

// Solo desde la misma PC: ver y elegir las carpetas.
func mediaAPI(w http.ResponseWriter, r *http.Request) {
	if r.Method == "POST" {
		var in struct {
			Kind, Dir string
			Pick      bool
			Only      bool // solo elegir la carpeta (la de una columna)
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<12)).Decode(&in) != nil || mediaExts[in.Kind] == nil {
			http.Error(w, "pedido inválido", 400)
			return
		}
		if in.Pick {
			dir, err := pickFolder()
			if err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			in.Dir = dir // vacío si se canceló
		}
		in.Dir = strings.Trim(strings.TrimSpace(in.Dir), `"`)
		if in.Dir != "" {
			if st, err := os.Stat(in.Dir); err != nil || !st.IsDir() {
				http.Error(w, "esa carpeta no existe", 400)
				return
			}
		}
		mu.Lock()
		if in.Only {
			json.NewEncoder(w).Encode(map[string]string{"dir": in.Dir})
			mu.Unlock()
			return
		}
		if in.Dir != "" || !in.Pick {
			folders[in.Kind] = in.Dir
			writeJSON("carpetas.json", folders)
			switch in.Kind {
			case "music":
				setTrack(0)
			case "sounds":
				live.Sounds = soundList()
			default:
				setPhoto(0)
				schedulePhoto()
			}
			broadcast()
		}
		mu.Unlock()
	}
	mu.Lock()
	defer mu.Unlock()
	out := map[string]any{}
	column := columnImages // acá se muestran las carpetas generales
	columnImages = ""
	defer func() { columnImages = column }()
	for k := range mediaExts {
		out[k] = map[string]any{"dir": folders[k], "count": len(mediaList(k))}
	}
	json.NewEncoder(w).Encode(out)
}

// /folder/music/<archivo> y /folder/images/<archivo>: solo lo que está en la lista.
func folderFile(w http.ResponseWriter, r *http.Request) {
	kind, name, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/folder/"), "/")
	mu.Lock()
	dir, list := folderOf(kind), []string{}
	if mediaExts[kind] != nil {
		list = mediaList(kind)
	}
	mu.Unlock()
	for _, f := range list {
		if f == name {
			http.ServeFile(w, r, filepath.Join(dir, f))
			return
		}
	}
	http.NotFound(w, r)
}
