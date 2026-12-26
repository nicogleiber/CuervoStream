package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
)

// La cámara del conductor es la fuente de captura que ya está en OBS. La mueve el módulo de
// CuervoStream: acá solo se le deja escrito dónde va (camara.json) y él deja la lista (camaras.json).
type rect struct {
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h"`
}

type devices struct {
	Camaras    []struct{ Name string }
	Microfonos []struct {
		Name   string `json:"name"`
		Device string `json:"device"`
	}
	Llamada string // "ok" o el motivo por el que no se pudo entrar
}

func readDevices() (in devices) {
	b, _ := os.ReadFile(filepath.Join(dataDir, "camaras.json"))
	json.Unmarshal(b, &in)
	return
}

func cameraList() []string {
	in := readDevices()
	out := []string{}
	for _, c := range in.Camaras {
		out = append(out, c.Name)
	}
	return out
}

func writeCamera(source string, r *rect, video ...bool) error {
	if list := cameraList(); source == "" && len(list) > 0 {
		source = list[0] // sin elegir: la primera, que es la cámara principal
	}
	want := map[string]any{"source": source, "active": r != nil}
	if r != nil {
		want["x"], want["y"], want["w"], want["h"] = r.X, r.Y, r.W, r.H
	}
	want["video"] = len(video) > 0 && video[0]
	return writeJSON("camara.json", want)
}

// Se escribe aparte y se renombra para que el módulo nunca lea un archivo a medias.
func writeJSON(name string, v any) error {
	b, _ := json.Marshal(v)
	tmp := filepath.Join(dataDir, name+".tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(dataDir, name))
}

// El conductor entra o sale de la videollamada; el módulo de CuervoStream hace el envío desde OBS.
type callRequest struct {
	On       bool   `json:"on"`
	Room     string `json:"room"`
	Password string `json:"password"`
	Stream   string `json:"stream"`
	Source   string `json:"source"`
	Mic      string `json:"mic"`
}

func writeCall(in callRequest) error {
	if list := cameraList(); in.Source == "" && len(list) > 0 {
		in.Source = list[0]
	}
	if mics := readDevices().Microfonos; in.Mic == "" && len(mics) > 0 {
		in.Mic = mics[0].Name
	}
	return writeJSON("llamada.json", in)
}

func onCall() bool {
	var in callRequest
	b, _ := os.ReadFile(filepath.Join(dataDir, "llamada.json"))
	json.Unmarshal(b, &in)
	return in.On
}

func hostCall(w http.ResponseWriter, r *http.Request) {
	var in callRequest
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<11)).Decode(&in) != nil ||
		(in.On && (in.Room == "" || in.Stream == "")) {
		http.Error(w, "pedido inválido", 400)
		return
	}
	if err := writeCall(in); err != nil {
		http.Error(w, err.Error(), 500)
	}
}

// Solo desde la misma PC (guard no deja pasar este pedido desde la red).
func camera(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Source string
		Rect   *rect
		Video  bool
	}
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in) != nil {
		http.Error(w, "pedido inválido", 400)
		return
	}
	if err := writeCamera(in.Source, in.Rect, in.Video); err != nil {
		http.Error(w, err.Error(), 500)
	}
}
