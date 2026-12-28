"""Pruebas del cambio de contraseña, sin red ni cuentas."""
import contextlib
import io
import os
import sys
import unittest
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import cambiar_clave as c  # noqa: E402

CX = {'url': 'https://abcd.supabase.co', 'anon': 'publica', 'email': 'sala@nucleo-ia.cl'}


class Pruebas(unittest.TestCase):
    def correr(self, claves, llaves='[{"name":"anon","api_key":"p"},{"name":"service_role","api_key":"LLAVE"}]', railway=0):
        self.comandos, self.cambios = [], []

        def run(cmd, **k):
            self.comandos.append((cmd, k.get('input')))
            return SimpleNamespace(stdout=llaves, returncode=railway if 'set' in cmd else 0)

        def admin(cx, llave, metodo, ruta, cuerpo=None):
            self.cambios.append((llave, metodo, ruta, cuerpo))
            return {'users': [{'id': 'otro', 'email': 'x@y.cl'}, {'id': 'u1', 'email': CX['email']}]}

        salida = io.StringIO()
        with mock.patch.multiple(c, conexion=lambda: CX, admin=admin, Sala=mock.Mock(), abierta=lambda: True), \
                mock.patch.object(c.subprocess, 'run', run), mock.patch.object(c.getpass, 'getpass', side_effect=claves), \
                contextlib.redirect_stdout(salida):
            try:
                c.main()
            finally:
                self.salida = salida.getvalue()

    def test_deja_la_misma_en_los_dos_lados_sin_mostrarla(self):
        self.correr(['corta', 'clave larga 1', 'distinta', 'clave larga 1', 'clave larga 1'])
        self.assertEqual(self.cambios[-1], ('LLAVE', 'PUT', '/u1', {'password': 'clave larga 1'}))
        cmd, entrada = self.comandos[-1]
        self.assertEqual(entrada, 'clave larga 1')
        self.assertNotIn('clave larga 1', ' '.join(cmd) + self.salida)
        self.assertNotIn('LLAVE', self.salida)

    def test_sin_acceso_a_supabase_no_cambia_nada(self):
        with self.assertRaises(SystemExit):
            self.correr([], llaves='error')
        self.assertEqual(self.cambios, [])

    def test_avisa_si_railway_falla(self):
        with self.assertRaisesRegex(SystemExit, 'otra vez'):
            self.correr(['clave larga 1'] * 2, railway=1)


if __name__ == '__main__':
    unittest.main()
