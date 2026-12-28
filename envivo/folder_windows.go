package main

import (
	"runtime"
	"syscall"
	"unsafe"
)

// Ventana de Windows para elegir una carpeta. Devuelve "" si se cancela.
func pickFolder() (string, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	ole, shell, user := syscall.NewLazyDLL("ole32.dll"), syscall.NewLazyDLL("shell32.dll"), syscall.NewLazyDLL("user32.dll")
	ole.NewProc("CoInitializeEx").Call(0, 2) // apartamento de un solo hilo
	defer ole.NewProc("CoUninitialize").Call()
	title, _ := syscall.UTF16PtrFromString("Elegí la carpeta")
	var name [260]uint16
	owner, _, _ := user.NewProc("GetForegroundWindow").Call()
	info := struct {
		Owner, Root      uintptr
		DisplayName      *uint16
		Title            *uint16
		Flags            uint32
		Callback, LParam uintptr
		Image            int32
	}{Owner: owner, DisplayName: &name[0], Title: title, Flags: 0x0001 | 0x0040} // solo carpetas, estilo nuevo
	pidl, _, _ := shell.NewProc("SHBrowseForFolderW").Call(uintptr(unsafe.Pointer(&info)))
	if pidl == 0 {
		return "", nil
	}
	defer ole.NewProc("CoTaskMemFree").Call(pidl)
	var path [32768]uint16
	shell.NewProc("SHGetPathFromIDListEx").Call(pidl, uintptr(unsafe.Pointer(&path[0])), uintptr(len(path)), 0)
	return syscall.UTF16ToString(path[:]), nil
}
