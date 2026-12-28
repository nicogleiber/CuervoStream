package main

// El programa en sí: botonera de sonidos, momentos, columnas, escaleta, limpieza y chequeos.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type Sound struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	URL  string `json:"url"`
}

type Sfx struct {
	Seq int    `json:"seq"`
	URL string `json:"url"` // vacío = silencio
	ID  string `json:"id"`
	Vol int    `json:"vol"`
}

type Check struct {
	Mic    string `json:"mic"` // ok, mudo, silencio, sin o vacío si no se sabe
	Camera bool   `json:"camera"`
	Music  int    `json:"music"`
	Images int    `json:"images"`
}

type Moment struct {
	ID     string            `json:"id"`
	Kind   string            `json:"kind"`
	Els    map[string]string `json:"els"` // on, off o vacío (no tocar)
	Third  string            `json:"third"`
	Screen string            `json:"screen"`
	Layout string            `json:"layout"`
	Guests []string          `json:"guests"`
	Sound  string            `json:"sound"`
	Images string            `json:"images"`
	Photos bool              `json:"photos"`
	Thirds []string          `json:"thirds"`
}

var builtinSounds = [][2]string{
	{"ting", "TING"}, {"aplausos", "Aplausos"}, {"risas", "Risas"}, {"redoble", "Redoble"}, {"platillo", "Ba-dum-tss"},
	{"error", "Error"}, {"chicharra", "Chicharra"}, {"suspenso", "Suspenso"},
	{"cortina-entrada", "Cortina de entrada"}, {"cortina-salida", "Cortina de salida"},
}

var (
	columnImages string // carpeta de imágenes de la columna en curso
	lastThird    string
)

// Los incluidos y los de tu carpeta. Un archivo tuyo con el mismo nombre reemplaza al incluido.
func soundList() []Sound {
	mine := map[string]string{}
	order := []string{}
	for _, f := range mediaList("sounds") {
		name := strings.TrimSuffix(f, filepath.Ext(f))
		id := strings.ToLower(name)
		if _, ok := mine[id]; !ok {
			order = append(order, id)
		}
		mine[id] = f
	}
	out := []Sound{}
	used := map[string]bool{}
	for _, b := range builtinSounds {
		s := Sound{b[0], b[1], "/sfx/" + b[0] + ".ogg"}
		if f := mine[b[0]]; f != "" {
			s.URL, used[b[0]] = folderURL("sounds", f), true
		}
		out = append(out, s)
	}
	for _, id := range order {
		if !used[id] {
			f := mine[id]
			out = append(out, Sound{id, strings.TrimSuffix(f, filepath.Ext(f)), folderURL("sounds", f)})
		}
	}
	return out
}

// se llama con mu tomado
func playSound(id string) {
	for _, s := range live.Sounds {
		if s.ID == id {
			live.Sfx.ID, live.Sfx.URL = s.ID, s.URL
			live.Sfx.Seq++
			return
		}
	}
}

func stopSound() {
	live.Sfx.ID, live.Sfx.URL = "", ""
	live.Sfx.Seq++
}

func activeProfile() map[string]any {
	for _, p := range state.Profiles {
		if p["id"] == state.Active {
			return p
		}
	}
	return nil
}

// Copia una parte del programa activo a una estructura.
func decode(key string, into any) {
	if p := activeProfile(); p != nil {
		b, _ := json.Marshal(p[key])
		json.Unmarshal(b, into)
	}
}

func findMoment(id string) (Moment, bool) {
	list := []Moment{}
	decode("momentos", &list)
	for _, m := range list {
		if m.ID == id {
			return m, true
		}
	}
	return Moment{}, false
}

// setThird pone o saca un zócalo y programa su salida automática. Se llama con mu tomado.
func setThird(id string) {
	var target map[string]any
	for _, t := range thirds() {
		if t["id"] == id {
			target = t
		}
	}
	live.OnAir = ""
	if target != nil {
		live.OnAir, lastThird = id, id
	}
	live.Seq++
	if timer != nil {
		timer.Stop()
	}
	if secs, _ := target["autoHide"].(float64); live.OnAir != "" && secs > 0 {
		seq := live.Seq
		timer = time.AfterFunc(time.Duration(secs*float64(time.Second)), func() {
			mu.Lock()
			defer mu.Unlock()
			if live.Seq == seq {
				live.OnAir = ""
				live.Seq++
				broadcast()
			}
		})
	}
}

func elements() map[string]*bool {
	return map[string]*bool{"logos": &live.Logos, "badge": &live.Badge, "clock": &live.Clock, "ticker": &live.Ticker, "social": &live.Social}
}

// Arma de una todo lo que pide el momento. Se llama con mu tomado.
func applyMoment(m Moment) {
	for k, flag := range elements() {
		switch m.Els[k] {
		case "on":
			*flag = true
		case "off":
			*flag = false
		}
	}
	videoOff()
	live.Moment = m.ID
	columnImages = m.Images
	setPhoto(0)
	if m.Screen != "" {
		texts := []struct{ ID, Title, Sub string }{}
		var screen struct {
			Texts []struct{ ID, Title, Sub string } `json:"texts"`
		}
		decode("screen", &screen)
		texts = append(texts, screen.Texts...)
		for _, t := range texts {
			if t.ID == m.Screen {
				screenAct("screen", t.ID, t.Title, t.Sub, 0)
			}
		}
	} else {
		screenAct("screen-off", "", "", "", 0)
	}
	setThird(m.Third)
	if m.Layout != "" {
		live.Call.Layout = m.Layout
		if m.Layout != "off" {
			for _, s := range []string{"s1", "s2", "s3"} {
				live.Call.On[s] = false
			}
			for _, s := range m.Guests {
				if isSlot(s) {
					live.Call.On[s] = true
				}
			}
		}
	}
	if m.Photos && live.Photo.Count > 0 && !live.Screen.On {
		live.Video = Video{On: true, Kind: "foto", Layout: live.Video.Layout, Frame: live.Video.Frame, Seq: live.Video.Seq + 1}
	}
	if m.Sound != "" {
		playSound(m.Sound)
	}
	schedulePhoto()
}

type Step struct {
	ID      string `json:"id"`
	Momento string `json:"momento"`
}

func goStep(index int) {
	list := []Step{}
	decode("rundown", &list)
	if index < 0 || index >= len(list) {
		return
	}
	m, ok := findMoment(list[index].Momento)
	if !ok {
		return
	}
	if live.Step != "" && live.Step != list[index].ID {
		live.Passed[live.Step] = true
	}
	live.Step = list[index].ID
	delete(live.Passed, live.Step)
	applyMoment(m)
}

func stepIndex(id string) int {
	list := []Step{}
	decode("rundown", &list)
	for i, s := range list {
		if s.ID == id {
			return i
		}
	}
	return -1
}

// El siguiente zócalo de la columna en curso, o de todos.
func nextThird() {
	ids := []string{}
	if m, ok := findMoment(live.Moment); ok && len(m.Thirds) > 0 {
		ids = m.Thirds
	} else {
		for _, t := range thirds() {
			if id, ok := t["id"].(string); ok {
				ids = append(ids, id)
			}
		}
	}
	if len(ids) == 0 {
		return
	}
	at := -1
	for i, id := range ids {
		if id == lastThird {
			at = i
		}
	}
	setThird(ids[(at+1)%len(ids)])
}

// se llama con mu tomado; devuelve false si no era una acción del programa
func programAct(action, id string, value int) bool {
	switch action {
	case "sound":
		playSound(id)
	case "sound-stop":
		stopSound()
	case "sound-vol":
		if value >= 0 && value <= 100 {
			live.Sfx.Vol = value
		}
	case "momento":
		if m, ok := findMoment(id); ok {
			applyMoment(m)
		}
	case "step":
		goStep(stepIndex(id))
	case "next":
		goStep(stepIndex(live.Step) + 1)
	case "prev":
		goStep(stepIndex(live.Step) - 1)
	case "rundown-reset":
		live.Step, live.Moment, live.Passed, columnImages = "", "", map[string]bool{}, ""
		setPhoto(0)
	case "third-next":
		nextThird()
	case "clear": // queda limpio: solo logos, reloj e invitados
		setThird("")
		live.Badge, live.Ticker, live.Social = false, false, false
		videoOff()
		screenAct("screen-off", "", "", "", 0)
		stopSound()
	case "lite":
		live.Lite = !live.Lite
		writeJSON("liviano.json", map[string]bool{"on": live.Lite})
	default:
		return false
	}
	schedulePhoto()
	broadcast()
	return true
}

// Invitado al aire: aparece su zócalo, si tiene uno atado. Se llama con mu tomado.
func guestThird(slot string) {
	for _, t := range thirds() {
		id, _ := t["id"].(string)
		if t["guest"] != slot {
			continue
		}
		if live.Call.On[slot] {
			setThird(id)
		} else if live.OnAir == id {
			setThird("")
		}
		return
	}
}

func readCheck() Check {
	var mic struct{ State string }
	b, _ := os.ReadFile(filepath.Join(dataDir, "micro.json"))
	json.Unmarshal(b, &mic)
	return Check{Mic: mic.State, Camera: len(cameraList()) > 0, Music: len(mediaList("music")), Images: len(mediaList("images"))}
}

// Mira el micrófono y las carpetas solo mientras hay alguien mirando.
func watchChecks() {
	for range time.Tick(time.Second) {
		mu.Lock()
		if len(clients) > 0 {
			if c := readCheck(); c != live.Check {
				live.Check = c
				broadcast()
			}
		}
		mu.Unlock()
	}
}

func loadProgram() {
	var lite struct{ On bool }
	b, _ := os.ReadFile(filepath.Join(dataDir, "liviano.json"))
	json.Unmarshal(b, &lite)
	live.Lite = lite.On
	live.Sounds = soundList()
}
