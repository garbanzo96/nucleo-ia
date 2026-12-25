.PHONY: all test ci verify test-serial test-verbose clean-cache verify-prod help

all: test

test ci verify:
	@./pruebas.sh

test-serial:
	@./pruebas.sh --serial

test-verbose:
	@./pruebas.sh --verbose

clean-cache:
	@./pruebas.sh --clean-cache

verify-prod:
	@./verificar.sh

help:
	@echo "Uso: make [objetivo]"
	@echo "  test (defecto)  Ejecuta toda la suite local en paralelo con caché externa"
	@echo "  test-serial     Ejecuta toda la suite en serie (para comparar tiempos)"
	@echo "  test-verbose    Ejecuta en paralelo mostrando la salida completa"
	@echo "  clean-cache     Limpia la caché externa de dependencias y corre la suite"
	@echo "  verify-prod     Verifica el sitio publicado con ./verificar.sh"
