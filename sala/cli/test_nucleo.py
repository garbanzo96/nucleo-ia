"""Pruebas del modo CLI: python3 -m unittest sala/cli/test_nucleo.py"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import nucleo  # noqa: E402

JS = """window.SALA_CONEXION = {
  url: 'https://abcd.supabase.co',    // comentario
  anon: 'eyJpublica',
  email: 'sala@nucleo-ia.cl',
};"""


class Pruebas(unittest.TestCase):
    def test_codigo_corto_busca_entre_uuid_completos(self):
        sala = mock.Mock()
        tema = '1a2b3c4d-1111-2222-3333-444444444444'
        sala.tabla.return_value = [{'id': tema, 'fuente_primaria': 'https://a.cl/x'}]
        self.assertEqual(nucleo.fuente_de(sala, '1a2b3c4d'), ('https://a.cl/x', tema))
        consulta = sala.tabla.call_args.args[0]
        self.assertIn('&id=gte.1a2b3c4d-0000-0000-0000-000000000000', consulta)
        self.assertIn('&id=lte.1a2b3c4d-ffff-ffff-ffff-ffffffffffff', consulta)
        self.assertIn('&limit=2', consulta)

    def test_codigo_ambiguo_exige_el_id_completo(self):
        sala = mock.Mock()
        temas = [{'id': f'ffffffff-1111-2222-3333-44444444444{i}', 'fuente_primaria': f'https://a.cl/{i}'} for i in range(2)]
        sala.tabla.return_value = temas
        with self.assertRaisesRegex(SystemExit, 'completo'):
            nucleo.fuente_de(sala, 'ffffffff')
        sala.tabla.return_value = temas[1:]
        self.assertEqual(nucleo.fuente_de(sala, temas[1]['id']), ('https://a.cl/1', temas[1]['id']))
        self.assertIn('&id=eq.' + temas[1]['id'], sala.tabla.call_args.args[0])

    def test_guardar_usa_la_rotacion_del_cierre(self):
        sala = mock.Mock()
        base = {'formato': 'F', 'tipo_gancho': 'G', 'fuente_primaria': 'https://a.cl/x'}
        final = {**base, 'formato': 'otro', 'tipo_gancho': 'nuevo', 'borrador': {'laminas': [{'titulo': 'a'}]}}
        sala.funcion.side_effect = [final, {'revision': 1}]
        nucleo.guardar(sala, base, '{}', '{}', None)
        post = sala.funcion.call_args.args[1]
        self.assertEqual((post['formato'], post['tipo_gancho']), ('otro', 'nuevo'))

    def test_lee_conexion(self):
        self.assertEqual(nucleo.leer_conexion(JS), {'url': 'https://abcd.supabase.co', 'anon': 'eyJpublica', 'email': 'sala@nucleo-ia.cl'})
        with self.assertRaises(SystemExit):
            nucleo.leer_conexion(JS.replace('https://abcd.supabase.co', 'http://evil.example'))

    def test_comando_claude_sin_herramientas(self):
        cmd = nucleo.comando_ia('claude', 'claude-opus-5-5', 'SIS', '/tmp/x')
        self.assertEqual(cmd[:4], ['claude', '-p', '--model', 'claude-opus-5-5'])
        self.assertEqual(cmd[cmd.index('--tools') + 1], '')
        self.assertIn('--no-session-persistence', cmd)
        self.assertTrue(cmd[-1].startswith('SIS'))

    def test_comando_codex_solo_lectura(self):
        cmd = nucleo.comando_ia('codex', 'gpt-x', 'SIS', '/tmp/x')
        self.assertEqual(cmd[:4], ['codex', 'exec', '-m', 'gpt-x'])
        self.assertEqual(cmd[cmd.index('-s') + 1], 'read-only')
        self.assertEqual(cmd[-1], '-')
        self.assertNotIn('SIS', cmd)  # en codex el sistema va por stdin

    def test_correr_ia_pasa_datos_por_stdin(self):
        paso = {'sistema': 'S', 'datos': {'a': 1}}
        with mock.patch.dict(os.environ, NUCLEO_SALA_CLAVE='prueba'), \
                mock.patch.object(nucleo.subprocess, 'run', return_value=mock.Mock(returncode=0, stdout='{"ok":1}', stderr='')) as run:
            self.assertEqual(nucleo.correr_ia('claude', None, paso), '{"ok":1}')
        self.assertEqual(run.call_args.kwargs['input'], '{"a": 1}')
        self.assertNotIn('NUCLEO_SALA_CLAVE', run.call_args.kwargs['env'].keys())
        with mock.patch.object(nucleo.subprocess, 'run', return_value=mock.Mock(returncode=1, stdout='', stderr='sin sesión')):
            with self.assertRaises(SystemExit):
                nucleo.correr_ia('claude', None, paso)


if __name__ == '__main__':
    unittest.main()
