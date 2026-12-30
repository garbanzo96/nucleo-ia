"""Pruebas del MCP local: python3 -m unittest sala/cli/test_mcp.py"""
import json
import os
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mcp  # noqa: E402

BASE = {'fuente_primaria': 'https://a.cl/x', 'formato': 'F', 'tipo_gancho': 'G'}


class Pruebas(unittest.TestCase):
    def pedir(self, sala, nombre, **a):
        with mock.patch.object(mcp, 'entrar', return_value=sala):
            r = mcp.responder({'id': 1, 'method': 'tools/call', 'params': {'name': nombre, 'arguments': a}})['result']
        return r['isError'], r['content'][0]['text']

    def test_habla_mcp_por_stdio(self):
        entrada = '\n'.join(['{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}', '{"jsonrpc":"2.0","method":"notifications/initialized"}',
                             'roto', '{"jsonrpc":"2.0","id":2,"method":"tools/list"}']) + '\n'
        r = subprocess.run([sys.executable, mcp.__file__], input=entrada, capture_output=True, text=True, timeout=20)
        a, b, c = map(json.loads, r.stdout.splitlines())
        self.assertEqual(a['result']['serverInfo']['name'], 'nucleo-sala')
        self.assertEqual(b['error']['code'], -32700)
        self.assertEqual({t['name'] for t in c['result']['tools']}, {'ver_temas', 'buscar_biblioteca', 'lanzar_radar', 'paso_redaccion', 'guardar_borrador'})

    def test_un_error_no_cierra_el_servidor(self):
        sala = mock.Mock()
        sala.funcion.side_effect = SystemExit('La sala respondió 422: x')
        self.assertEqual(self.pedir(sala, 'buscar_biblioteca', consulta='q'), (True, 'La sala respondió 422: x'))
        self.assertTrue(self.pedir(sala, 'buscar_biblioteca')[0])
        self.assertTrue(self.pedir(sala, 'publicar_web')[0])

    def test_borrador_con_codigo_conserva_el_tema_y_la_rotacion(self):
        sala = mock.Mock()
        tema = '1a2b3c4d-1111-2222-3333-444444444444'
        sala.tabla.return_value = [{'id': tema, 'fuente_primaria': BASE['fuente_primaria']}]
        sala.funcion.side_effect = [{'formatos': ['inicial'], 'ganchos': ['inicial']},
                                    {'formato': 'F', 'tipo_gancho': 'G', 'paso': {'datos': {}}}]
        error, texto = self.pedir(sala, 'paso_redaccion', paso='borrador', tema=tema[:8])
        self.assertFalse(error)
        self.assertEqual(json.loads(texto), {**BASE, 'candidato_id': tema, 'paso': {'datos': {}}})
        self.assertEqual(sala.funcion.call_args.args[1]['fuente_primaria'], BASE['fuente_primaria'])

    def test_guardar_exige_informe_completo_y_no_publica(self):
        sala, borrador = mock.Mock(), {'laminas': [{'titulo': 'a'}], 'descripcion': 'd'}
        informe = {'laminas': [{'respaldada': False, 'explicacion': 'ojo'}], 'descripcion_respaldada': True}
        for incompleto in [{}, {'laminas': informe['laminas']}, {**informe, 'laminas': [None]},
                           {**informe, 'laminas': [{'respaldada': True}]},
                           {**informe, 'laminas': [{'respaldada': 'sí', 'explicacion': 'ok'}]}]:
            self.assertTrue(self.pedir(sala, 'guardar_borrador', **BASE, borrador=borrador, informe=incompleto)[0])
        sala.funcion.assert_not_called()
        sala.funcion.side_effect = [{**BASE, 'borrador': borrador, 'alertas': ['ojo'], 'advertencia': 'w'}, {'id': 'i', 'revision': 1, 'estado': 'borrador'}]
        error, texto = self.pedir(sala, 'guardar_borrador', **BASE, borrador=borrador, informe=informe, candidato_id='c')
        self.assertFalse(error)
        self.assertEqual(json.loads(texto)['alertas'], ['ojo'])
        self.assertEqual([c.args[0] for c in sala.funcion.call_args_list], ['arnes', 'guardar_post'])
        self.assertEqual(sala.funcion.call_args.args[1]['candidato_id'], 'c')

    def test_renueva_la_sesion(self):
        with mock.patch.object(mcp, '_sesion', (None, 0)), mock.patch.object(mcp, 'clave', return_value='x'), \
                mock.patch.object(mcp.nucleo, 'Sala') as Sala, mock.patch.object(mcp.time, 'time', side_effect=[0, 100, 5000, 5000]):
            mcp.entrar(); mcp.entrar(); mcp.entrar()
        self.assertEqual(Sala.call_count, 2)


if __name__ == '__main__':
    unittest.main()
