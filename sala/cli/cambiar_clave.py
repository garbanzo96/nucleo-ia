#!/usr/bin/env python3
"""Deja una sola contraseña para la sala: la misma en Supabase y en Railway.

  python3 cambiar_clave.py

Pide la contraseña nueva sin mostrarla. No la guarda, ni tampoco la clave de administrador que lee de Supabase.
Usa la sesión de Supabase de este computador; si falta la de Railway, abre el navegador para autorizarla.
"""
import getpass
import json
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from nucleo import Sala, conexion

SUPABASE = ['npx', '-y', 'supabase@2.40.7']
RAILWAY = ['npx', '-y', '@railway/cli@5.91.2']
SERVICIO = ['--project', 'f6dac3d4-b3db-498c-b3eb-249b13c32e45', '--environment', 'a1020245-6b60-4a94-8621-4ee7c26fd26e',
            '--service', '01d8f755-58e5-46ea-9615-ff1717062698']
ESTADO = 'https://nucleo-ia.cl/api/webinars'


def clave_admin(ref):
    r = subprocess.run([*SUPABASE, 'projects', 'api-keys', '--project-ref', ref, '-o', 'json'], capture_output=True, text=True)
    try:
        return next(k['api_key'] for k in json.loads(r.stdout) if k['name'] == 'service_role')
    except (ValueError, KeyError, TypeError, StopIteration):
        raise SystemExit('No se pudo leer el proyecto de Supabase. Corre `npx -y supabase@2.40.7 login` y prueba de nuevo.') from None


def admin(cx, llave, metodo, ruta, cuerpo=None):
    req = Request(cx['url'] + '/auth/v1/admin/users' + ruta, method=metodo, data=None if cuerpo is None else json.dumps(cuerpo).encode(),
                  headers={'apikey': llave, 'Authorization': 'Bearer ' + llave, 'Content-Type': 'application/json'})
    try:
        with urlopen(req, timeout=30) as r:
            return json.load(r)
    except HTTPError as e:
        raise SystemExit(f'Supabase no aceptó el cambio (HTTP {e.code}). Railway quedó como estaba.') from None


def pedir_clave():
    while True:
        clave = getpass.getpass('Contraseña nueva de la sala (no se ve al escribir): ')
        if len(clave) < 8 or clave != clave.strip():
            print('Usa al menos 8 caracteres, sin espacios al principio ni al final.')
        elif clave != getpass.getpass('Repítela: '):
            print('No coinciden.')
        else:
            return clave


def abierta():
    try:
        with urlopen(ESTADO, timeout=15) as r:
            return json.load(r).get('disponible') is True
    except (URLError, ValueError, TimeoutError):
        return False


def main():
    cx = conexion()
    print('Revisando los accesos…')
    # Todo lo que puede faltar se comprueba antes de cambiar algo.
    llave = clave_admin(cx['url'].split('//')[1].split('.')[0])
    usuario = next((u['id'] for u in admin(cx, llave, 'GET', '?per_page=1000')['users'] if u.get('email') == cx['email']), None)
    if not usuario:
        raise SystemExit(f'No existe {cx["email"]} en Supabase.')
    if subprocess.run([*RAILWAY, 'whoami'], capture_output=True).returncode and subprocess.run([*RAILWAY, 'login']).returncode:
        raise SystemExit('Falta autorizar Railway. No se cambió nada.')

    clave = pedir_clave()
    admin(cx, llave, 'PUT', '/' + usuario, {'password': clave})
    Sala(cx, clave)
    print('Supabase: lista.')
    # Por stdin: como argumento quedaría a la vista en la lista de procesos.
    if subprocess.run([*RAILWAY, 'variable', 'set', 'SALA_PASSWORD', '--stdin', *SERVICIO], input=clave, text=True,
                      stdout=subprocess.DEVNULL).returncode:
        raise SystemExit('Railway no aceptó el cambio. Corre esto otra vez con la misma contraseña.')
    print('Railway: lista. El sitio se está reiniciando…')
    for _ in range(36):
        if abierta():
            print('Listo: https://nucleo-ia.cl/sala/ se abre con esa única contraseña.')
            return
        time.sleep(5)
    raise SystemExit('Las dos quedaron iguales, pero el sitio aún no responde. Mira el despliegue en Railway.')


if __name__ == '__main__':
    main()
