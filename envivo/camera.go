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
	Vcam string // "ok" o "error" después de pedir la cámara virtual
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

func writeCamera(source string, r *rect) error {
	if list := cameraList(); source == "" && len(list) > 0 {
		source = list[0] // sin elegir: la primera, que es la cámara principal
	}
	want := map[string]any{"source": source, "active": r != nil}
	if r != nil {
		want["x"], want["y"], want["w"], want["h"] = r.X, r.Y, r.W, r.H
	}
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

// Qué muestra la cámara virtual con la que el conductor entra a la videollamada.
func vcam(w http.ResponseWriter, r *http.Request) {
	var in struct{ Mode, Source string }
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in) != nil ||
		(in.Mode != "" && in.Mode != "camera" && in.Mode != "program") {
		http.Error(w, "pedido inválido", 400)
		return
	}
	if list := cameraList(); in.Source == "" && len(list) > 0 {
		in.Source = list[0]
	}
	if err := writeJSON("vcam.json", map[string]any{"mode": in.Mode, "source": in.Source}); err != nil {
		http.Error(w, err.Error(), 500)
	}
}

// Solo desde la misma PC (guard no deja pasar este pedido desde la red).
func camera(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Source string
		Rect   *rect
	}
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in) != nil {
		http.Error(w, "pedido inválido", 400)
		return
	}
	if err := writeCamera(in.Source, in.Rect); err != nil {
		http.Error(w, err.Error(), 500)
	}
}
