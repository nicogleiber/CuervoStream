package main

import (
	"encoding/json"
	"net/http"
	"time"
)

// Invitados (VDO.Ninja): qué se ve y quién está conectado.
type Call struct {
	Layout   string          `json:"layout"` // off, iguales, grande, pip
	Featured string          `json:"featured"`
	Frame    bool            `json:"frame"`
	Names    bool            `json:"names"`
	On       map[string]bool `json:"on"`
	Mute     map[string]bool `json:"mute"`
	Vol      map[string]int  `json:"vol"`
	Present  map[string]bool `json:"present"`
}

func newCall() Call {
	return Call{Layout: "off", Featured: "host", Names: true, On: map[string]bool{}, Mute: map[string]bool{}, Vol: map[string]int{}, Present: map[string]bool{}}
}

var seen = map[string]time.Time{} // último aviso de conexión de cada invitado

func isSlot(s string) bool { return s == "s1" || s == "s2" || s == "s3" }

// se llama con mu tomado; devuelve false si no era una acción de invitados
func callAct(action, id string, value int) bool {
	c := &live.Call
	switch action {
	case "layout":
		if id == "off" || id == "iguales" || id == "grande" || id == "pip" {
			c.Layout = id
		}
	case "featured":
		if id == "host" || isSlot(id) {
			c.Featured = id
		}
	case "frame":
		c.Frame = !c.Frame
	case "names":
		c.Names = !c.Names
	case "guest":
		if isSlot(id) {
			c.On[id] = !c.On[id]
		}
	case "mute":
		if isSlot(id) {
			c.Mute[id] = !c.Mute[id]
		}
	case "vol":
		if isSlot(id) && value >= 0 && value <= 100 {
			c.Vol[id] = value
		}
	default:
		return false
	}
	return true
}

// se llama con mu tomado
func refreshPresence() bool {
	changed := false
	for _, s := range []string{"s1", "s2", "s3"} {
		p := time.Since(seen[s]) < 8*time.Second
		if live.Call.Present[s] != p {
			live.Call.Present[s] = p
			changed = true
		}
	}
	return changed
}

// La salida de OBS avisa cada pocos segundos qué invitados está recibiendo.
func presence(w http.ResponseWriter, r *http.Request) {
	var in struct{ On, Off []string }
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in) != nil {
		http.Error(w, "pedido inválido", 400)
		return
	}
	mu.Lock()
	defer mu.Unlock()
	for _, s := range in.On {
		if isSlot(s) {
			seen[s] = time.Now()
		}
	}
	for _, s := range in.Off {
		if isSlot(s) {
			delete(seen, s)
		}
	}
	if refreshPresence() {
		broadcast()
	}
}

func watchPresence() {
	for range time.Tick(2 * time.Second) {
		mu.Lock()
		if refreshPresence() {
			broadcast()
		}
		mu.Unlock()
	}
}

// Al celular no le llegan la contraseña de la sala ni la de OBS: solo los nombres.
func publicProfiles(in []map[string]any) []map[string]any {
	out := []map[string]any{}
	for _, p := range in {
		q := map[string]any{}
		for k, v := range p {
			q[k] = v
		}
		if c, ok := p["call"].(map[string]any); ok {
			names := []any{}
			if guests, ok := c["guests"].([]any); ok {
				for _, g := range guests {
					m, _ := g.(map[string]any)
					names = append(names, map[string]any{"name": m["name"]})
				}
			}
			q["call"] = map[string]any{"enabled": c["enabled"], "guests": names}
		}
		out = append(out, q)
	}
	return out
}
