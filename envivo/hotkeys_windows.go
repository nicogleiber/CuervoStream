package main

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

// Atajos globales: Ctrl+Alt+1..9 muestra/oculta, Ctrl+Alt+0 oculta, Ctrl+Alt+L logos,
// V cartel EN VIVO, C reloj, T cinta, R redes.
// Invitados: G partes iguales, D destacado, P cuadro en cuadro, X sin invitados.
func hotkeys() {
	runtime.LockOSThread()
	user32 := syscall.NewLazyDLL("user32.dll")
	register := user32.NewProc("RegisterHotKey")
	getMessage := user32.NewProc("GetMessageW")
	keys := []uintptr{'0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'L', 'V', 'C', 'T', 'R', 'G', 'D', 'P', 'X'}
	for i, k := range keys {
		const altCtrlNoRepeat = 0x0001 | 0x0002 | 0x4000
		if r, _, _ := register.Call(0, uintptr(i), altCtrlNoRepeat, k); r == 0 {
			fmt.Printf("Aviso: el atajo Ctrl+Alt+%c ya lo usa otro programa.\n", rune(k))
		}
	}
	var msg struct {
		hwnd           uintptr
		message        uint32
		wParam, lParam uintptr
		time           uint32
		x, y           int32
		extra          uint32
	}
	for {
		r, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		if msg.message != 0x0312 {
			continue
		}
		switch i := int(msg.wParam); {
		case i == 0:
			act("hide", "", -1)
		case i >= 15:
			act("layout", []string{"iguales", "grande", "pip", "off"}[i-15], -1)
		case i >= 10:
			act([]string{"logos", "badge", "clock", "ticker", "social"}[i-10], "", -1)
		default:
			act("toggle", "", i-1)
		}
	}
}
