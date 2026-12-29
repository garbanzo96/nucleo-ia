#!/bin/bash
# Revisa el sitio después de publicar. No cambia nada ni necesita claves.
#   ./verificar.sh                         producción
#   ./verificar.sh http://127.0.0.1:8080   una copia local
cd "$(dirname "$0")" || exit 1
base=${1:-https://nucleo-ia.cl}; fallas=0
revisa(){ # nombre, esperado, obtenido
  if [[ "$3" == "$2" ]]; then echo "ok     $1"; else echo "FALLA  $1: se esperaba «$2» y llegó «$3»"; fallas=$((fallas+1)); fi
}
pide(){ curl --path-as-is -s -m 20 -o /dev/null -w "$2" "$1"; }

for ruta in / /en/ /notas/ /notas/index.json /base.css /styles.css /app.js /robots.txt; do revisa "$ruta" 200 "$(pide "$base$ruta" '%{http_code}')"; done
for ruta in /no-existe /README.md /DESPLIEGUE.md /server.mjs /.git/config /agentes/ejecutar.py /pruebas.sh; do revisa "$ruta no se publica" 404 "$(pide "$base$ruta" '%{http_code}')"; done
for ruta in /sala/ /sala/sala.js /%2Fsala/sala.js; do revisa "$ruta pide contraseña y no se guarda" '401 no-store' "$(pide "$base$ruta" '%{http_code} %header{cache-control}')"; done

if [[ "$base" == https://nucleo-ia.cl ]]; then
  for alias in http://nucleo-ia.cl https://www.nucleo-ia.cl https://web-production-fa22a038.up.railway.app; do
    revisa "$alias redirige" '301 https://nucleo-ia.cl/notas/' "$(pide "$alias/notas/" '%{http_code} %{redirect_url}')"
  done
  revisa 'radar.nucleo-ia.cl abre la sala' '302 https://radar.nucleo-ia.cl/sala/' "$(pide https://radar.nucleo-ia.cl/ '%{http_code} %{redirect_url}')"
  revisa 'radar.nucleo-ia.cl/sala/ pide contraseña' '401 no-store' "$(pide https://radar.nucleo-ia.cl/sala/ '%{http_code} %header{cache-control}')"
  for sitio in nucleo-ia.cl www.nucleo-ia.cl radar.nucleo-ia.cl; do
    openssl s_client -connect $sitio:443 -servername $sitio </dev/null 2>/dev/null | openssl x509 -noout -checkend 1209600 >/dev/null 2>&1
    revisa "certificado de $sitio con más de 14 días" 0 $?
  done
  # Lo publicado debe ser lo último de main. Una diferencia indica un despliegue pendiente o fallido.
  if git fetch -q origin main; then
    for archivo in index.html en/index.html notas/index.html notas/index.json base.css styles.css app.js; do
      revisa "$archivo es el de main" "$(git show "origin/main:$archivo" | shasum)" "$(curl -s -m 20 "$base/$archivo" | shasum)"
    done
  else revisa 'leer main de GitHub' sí no; fi
fi
echo; if ((fallas)); then echo "$fallas revisiones fallaron. Sigue DESPLIEGUE.md."; exit 1; fi; echo 'Todo en orden.'
