package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf16"
)

var recommended = []string{"Montserrat", "Inter", "Poppins", "Oswald", "Bebas Neue", "Roboto Condensed", "Archivo Black", "Barlow", "Anton", "Nunito"}

// Lee el nombre de familia de la tabla "name" de un TTF/OTF/TTC.
func families(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	read := func(off int64, n int) []byte {
		b := make([]byte, n)
		if _, err := f.ReadAt(b, off); err != nil {
			return nil
		}
		return b
	}
	offsets := []int64{0}
	if h := read(0, 12); h != nil && string(h[:4]) == "ttcf" {
		offsets = nil
		for i := 0; i < int(binary.BigEndian.Uint32(h[8:])) && i < 64; i++ {
			if o := read(int64(12+4*i), 4); o != nil {
				offsets = append(offsets, int64(binary.BigEndian.Uint32(o)))
			}
		}
	}
	out := []string{}
	for _, base := range offsets {
		h := read(base, 12)
		if h == nil {
			continue
		}
		for i := 0; i < int(binary.BigEndian.Uint16(h[4:])); i++ {
			e := read(base+12+int64(16*i), 16)
			if e == nil || string(e[:4]) != "name" {
				continue
			}
			t := int64(binary.BigEndian.Uint32(e[8:]))
			nh := read(t, 6)
			if nh == nil {
				break
			}
			strs := t + int64(binary.BigEndian.Uint16(nh[4:]))
			for j := 0; j < int(binary.BigEndian.Uint16(nh[2:])); j++ {
				r := read(t+6+int64(12*j), 12)
				if r == nil {
					break
				}
				// plataforma Windows (3), idioma inglés (0x409), familia (1)
				if binary.BigEndian.Uint16(r) != 3 || binary.BigEndian.Uint16(r[4:]) != 0x409 || binary.BigEndian.Uint16(r[6:]) != 1 {
					continue
				}
				s := read(strs+int64(binary.BigEndian.Uint16(r[10:])), int(binary.BigEndian.Uint16(r[8:])))
				u := make([]uint16, len(s)/2)
				for k := range u {
					u[k] = binary.BigEndian.Uint16(s[2*k:])
				}
				out = append(out, string(utf16.Decode(u)))
			}
		}
	}
	return out
}

func installed() []string {
	dirs := []string{filepath.Join(os.Getenv("WINDIR"), "Fonts"), filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "Windows", "Fonts"), "/usr/share/fonts", "/Library/Fonts"}
	seen := map[string]bool{}
	for _, d := range dirs {
		if !filepath.IsAbs(d) {
			continue
		}
		filepath.WalkDir(d, func(p string, e os.DirEntry, err error) error {
			if err == nil && !e.IsDir() {
				switch strings.ToLower(filepath.Ext(p)) {
				case ".ttf", ".otf", ".ttc":
					for _, n := range families(p) {
						seen[n] = true
					}
				}
			}
			return nil
		})
	}
	out := []string{}
	for n := range seen {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

func get(u string) ([]byte, error) {
	req, _ := http.NewRequest("GET", u, nil)
	// Con un navegador moderno Google entrega WOFF2, mucho más liviano.
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36")
	res, err := (&http.Client{Timeout: 20 * time.Second}).Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("respuesta %d", res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, 4<<20))
}

var (
	fontURL = regexp.MustCompile(`https://fonts\.gstatic\.com/[^)\s]+\.woff2`)
	latin   = regexp.MustCompile(`(?s)/\* latin \*/\s*(@font-face\s*\{.*?\})`)
)

// Baja una tipografía recomendada y la guarda: después funciona sin internet.
func download(family string) error {
	slug := strings.ReplaceAll(family, " ", "+")
	css, err := get("https://fonts.googleapis.com/css2?family=" + slug + ":wght@400;700&display=swap")
	if err != nil { // las que tienen un solo grosor
		css, err = get("https://fonts.googleapis.com/css2?family=" + slug + "&display=swap")
	}
	if err != nil {
		return err
	}
	out := ""
	for i, m := range latin.FindAllStringSubmatch(string(css), -1) {
		src := fontURL.FindString(m[1])
		b, err := get(src)
		if src == "" || err != nil {
			return fmt.Errorf("no se pudo bajar %s", family)
		}
		name := fmt.Sprintf("%s-%d.woff2", strings.ReplaceAll(family, " ", "_"), i)
		if err := os.WriteFile(filepath.Join(dataDir, "fonts", name), b, 0o600); err != nil {
			return err
		}
		out += strings.Replace(m[1], src, "/fonts/"+name, 1) + "\n"
	}
	if out == "" {
		return fmt.Errorf("Google no devolvió la tipografía %s", family)
	}
	return os.WriteFile(filepath.Join(dataDir, "fonts", strings.ReplaceAll(family, " ", "_")+".css"), []byte(out), 0o600)
}

func downloaded(family string) bool {
	_, err := os.Stat(filepath.Join(dataDir, "fonts", strings.ReplaceAll(family, " ", "_")+".css"))
	return err == nil
}

func fontRoutes(mux *http.ServeMux) {
	var cache []string
	mux.HandleFunc("/api/fonts", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		if cache == nil {
			cache = installed()
		}
		c := cache
		mu.Unlock()
		g := []map[string]any{}
		for _, f := range recommended {
			g = append(g, map[string]any{"name": f, "ready": downloaded(f)})
		}
		json.NewEncoder(w).Encode(map[string]any{"installed": c, "google": g})
	})
	mux.HandleFunc("/api/gfont", func(w http.ResponseWriter, r *http.Request) {
		fam := r.URL.Query().Get("family")
		for _, f := range recommended {
			if f == fam && r.Method == "POST" {
				if err := download(f); err != nil {
					http.Error(w, err.Error(), 502)
				}
				return
			}
		}
		http.Error(w, "tipografía no permitida", 400)
	})
	mux.HandleFunc("/fonts/all.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css")
		list, _ := filepath.Glob(filepath.Join(dataDir, "fonts", "*.css"))
		for _, f := range list {
			b, _ := os.ReadFile(f)
			w.Write(b)
		}
	})
	mux.Handle("/fonts/", http.StripPrefix("/fonts/", http.FileServer(http.Dir(filepath.Join(dataDir, "fonts")))))
}
