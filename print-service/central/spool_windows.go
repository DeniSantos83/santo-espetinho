package main

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

var spool = syscall.NewLazyDLL("winspool.drv")

func imprimir(nome string, dados []byte) error {
	if nome == "" {
		return fmt.Errorf("Impressora nao configurada")
	}
	name, err := syscall.UTF16PtrFromString(nome)
	if err != nil {
		return err
	}
	var h uintptr
	ok, _, e := spool.NewProc("OpenPrinterW").Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&h)), 0)
	if ok == 0 {
		return e
	}
	defer spool.NewProc("ClosePrinter").Call(h)
	titulo, _ := syscall.UTF16PtrFromString("Nova Espetaria - Pedido")
	raw, _ := syscall.UTF16PtrFromString("RAW")
	info := [3]*uint16{titulo, nil, raw}
	ok, _, e = spool.NewProc("StartDocPrinterW").Call(h, 1, uintptr(unsafe.Pointer(&info)))
	runtime.KeepAlive(info)
	if ok == 0 {
		return e
	}
	defer func() {
		if ok == 0 {
			spool.NewProc("AbortPrinter").Call(h)
		}
	}()
	ok, _, e = spool.NewProc("StartPagePrinter").Call(h)
	if ok == 0 {
		return e
	}
	var n uint32
	ok, _, e = spool.NewProc("WritePrinter").Call(h, uintptr(unsafe.Pointer(&dados[0])), uintptr(len(dados)), uintptr(unsafe.Pointer(&n)))
	if ok == 0 {
		return e
	}
	if int(n) != len(dados) {
		ok = 0
		return fmt.Errorf("Impressao incompleta")
	}
	ok, _, e = spool.NewProc("EndPagePrinter").Call(h)
	if ok == 0 {
		return e
	}
	ok, _, e = spool.NewProc("EndDocPrinter").Call(h)
	if ok == 0 {
		return e
	}
	return nil
}
