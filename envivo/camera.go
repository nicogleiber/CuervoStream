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

func cameraList() []string {
	var in struct {
		Camaras []struct{ Name string }
	}
	b, _ := os.ReadFile(filepath.Join(dataDir, "camaras.json"))
	json.Unmarshal(b, &in)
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
	b, _ := json.Marshal(want)
	tmp := filepath.Join(dataDir, "camara.tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(dataDir, "camara.json"))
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
