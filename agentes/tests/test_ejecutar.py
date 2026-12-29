import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from ejecutar import fecha_parseada, noticias, academicos, texto, cerrar_colgados, run, Supabase
from nucleo import es_primaria

class DB:
    def __init__(self): self.insertadas=[]
    def insert(self, table, rows, unica=None): self.insertadas.extend(rows); self.unica=unica
    def rows(self, table, select='*'): return [{'doi':'10.1/visto'}]

class Ejecucion(unittest.TestCase):
    def test_fechas_y_texto_de_rss(self):
        self.assertEqual(fecha_parseada('2026-11-18T10:00:00Z'),datetime(2026,11,18,10,tzinfo=timezone.utc))
        self.assertIsNone(fecha_parseada('sin fecha'))
        self.assertEqual(texto('<p>A &amp; B</p>'),'A & B')

    def test_agrupa_primarias_y_descarta_anteriores(self):
        db=DB(); fuentes=[{'id':'a','peso':1}]
        items=[{'url':'https://test.cl/a','titulo':'A','fecha':'2026-11-18T10:00:00Z','fuente_id':'a'},
               {'url':'https://test.cl/b','titulo':'B','fecha':'2026-11-18T10:00:00Z','fuente_id':'a'},
               {'url':'https://test.cl/c','titulo':'Viejo','fecha':'2026-11-16T10:00:00Z','fuente_id':'a'}]
        def analizar(item, _): return {**item,'fuente_primaria':'https://doi.org/10.1/igual'}
        with patch('ejecutar.recoger_fuente',return_value=items), patch('ejecutar.analizar_noticia',side_effect=analizar):
            n,total,failed=noticias(db,fuentes,[],desde=datetime(2026,11,17,tzinfo=timezone.utc))
        self.assertEqual((n,total,failed),(1,1,0)); self.assertNotIn('fecha',db.insertadas[0])

    def test_la_ventana_recupera_notas_perdidas_sin_repetir_las_vistas(self):
        google='https://news.google.com/rss/articles/CBMiabc?oc=5'
        class Base(DB):
            trabajos=[{'tipo':'noticias','estado':'completado','terminado_en':'2026-12-22T10:06:00+00:00'}]
            def rows(self, table, select='*'):
                return {'fuentes':[{'id':'a','peso':1}],'trabajos':self.trabajos,
                        'candidatos':[{'url':google,'estado':'nuevo'},{'url':'https://test.cl/descartada','estado':'descartado'}]}.get(table,[])
            def insert(self, table, rows, unica=None):
                if table=='candidatos': self.insertadas.extend(rows)
            def update(self,*_): pass
        notas={'https://test.cl/solo-dia':'2026-12-22','https://test.cl/durante-la-corrida':'2026-12-22T10:03:00Z','https://test.cl/fuente-caida':'2026-12-21T15:00:00Z',
               'https://test.cl/normal':'2026-12-22T20:00:00Z',google:'2026-12-22T09:00:00Z','https://test.cl/descartada':'2026-12-22T09:00:00Z','https://test.cl/antigua':'2026-12-10T09:00:00Z'}
        def correr(db):
            items=[{'url':u,'titulo':u,'fecha':f,'fuente_id':'a'} for u,f in notas.items()]
            with patch.dict('os.environ',{'SUPABASE_URL':'https://prueba.test','SUPABASE_SERVICE_ROLE_KEY':'x'},clear=True), patch('ejecutar.Supabase',return_value=db), patch('ejecutar.recoger_fuente',return_value=items), patch('ejecutar.analizar_noticia',side_effect=lambda i,_:{**i,'fuente_primaria':None}):
                run('noticias','yo')
            return {i['url'].rsplit('/',1)[1] for i in db.insertadas}
        nuevas={'solo-dia','durante-la-corrida','fuente-caida','normal'}
        self.assertEqual(correr(Base()),nuevas)
        primera=Base(); primera.trabajos=[]  # sin corrida anterior no hay corte por fecha
        self.assertEqual(correr(primera),nuevas|{'antigua'})

    def test_avance_del_radar_y_resumen_final(self):
        class Base(DB):
            def rows(self, *_): return []
            def update(self, tabla, ident, valores): cambios.append(valores)
        cambios = []
        with patch('ejecutar.sala_api.activa', return_value=True), patch('ejecutar.sala_api.SalaApi', return_value=Base()), \
             patch('ejecutar.noticias', return_value=(1, 2, 0)), patch('ejecutar.traducir_notas', return_value='Traducidas'), \
             patch('ejecutar.mesa_de_edicion', return_value='Agrupadas'), patch('ejecutar.expansion_guardada', return_value=[]), \
             patch('ejecutar.academicos', return_value=(2, 3, 0)), patch('ejecutar.indexar_pendientes', return_value=1):
            resumen = run('ambos', 'yo')
            self.assertEqual([paso['detalle'].split(' · ')[0] for paso in cambios[1:-1]],
                             [f'Paso {i} de 5' for i in range(1, 6)])
            self.assertEqual(cambios[-1]['detalle'], ' '.join(resumen))
            self.assertEqual(cambios[-1]['estado'], 'completado')
            cambios.clear()
            run('academico', 'yo')
            self.assertIn('Paso 1 de 2', cambios[1]['detalle'])

    def test_academico_deduplica_doi_y_no_acepta_enlaces_caidos(self):
        db=DB(); works=[{'titulo':'Nuevo','doi':'10.1/nuevo'},{'titulo':'Ya visto','doi':'10.1/visto'},{'titulo':'Caído','doi':'10.1/caido'},{'titulo':'sin doi','doi':None}]
        with patch('ejecutar.academico.buscar',return_value=works), patch('ejecutar.academico.buscar_semantic_scholar',return_value=works), patch('ejecutar.academico.buscar_crossref',return_value=[]), patch('ejecutar.academico.buscar_pubmed',return_value=[]), patch('ejecutar.academico.buscar_arxiv',return_value=[]), patch('ejecutar.radar.disponible',side_effect=lambda u:'caido' not in u), patch('ejecutar.academico.texto_europepmc',return_value=(None,None,None)), patch('ejecutar.academico.abstract_semantic_scholar',return_value=None):
            count,total,failed=academicos(db,['IA'])
        self.assertEqual((count,total,failed),(1,1,0)); self.assertEqual(db.insertadas[0]['titulo'],'Nuevo')
        self.assertEqual(db.unica,'doi')  # otra corrida pudo guardar el mismo paper mientras esta revisaba
        self.assertEqual((db.insertadas[0]['hallazgo'],db.insertadas[0]['texto_fuente']),('no consta','sin texto accesible'))

    def test_academico_respeta_el_tope_de_tiempo(self):
        db=DB(); works=[{'titulo':f'P{i}','doi':f'10.1/p{i}'} for i in range(5)]; tiempos=iter([0,0]+[10_000]*20)
        with patch('ejecutar.academico.buscar',return_value=works), patch('ejecutar.academico.buscar_semantic_scholar',return_value=[]), patch('ejecutar.academico.buscar_crossref',return_value=[]), patch('ejecutar.academico.buscar_pubmed',return_value=[]), patch('ejecutar.academico.buscar_arxiv',return_value=[]), patch('ejecutar.radar.disponible',return_value=True) as disp:
            count,_,_=academicos(db,['IA'],reloj=lambda:next(tiempos))
        self.assertEqual(count,0); disp.assert_not_called()

    def test_insertar_salta_lo_ya_guardado_por_su_columna_unica(self):
        db=Supabase('https://prueba.test','x')
        with patch.object(db,'request') as pedir:
            db.insert('papers',[{'doi':'10.1/a'}],'doi'); db.insert('papers',[{'doi':'10.1/a'}])
        self.assertEqual([(c.args[1],c.args[3]) for c in pedir.call_args_list],[('papers?on_conflict=doi','resolution=ignore-duplicates,return=minimal'),('papers','return=minimal')])

    def test_cierra_corridas_colgadas_sin_tocar_las_vigentes(self):
        vieja,nueva='2026-01-01T00:00:00+00:00',datetime.now(timezone.utc).isoformat()
        class Base:
            cambios=[]
            def rows(self,*_): return [{'id':'a','estado':'en_curso','creado_en':vieja},{'id':'b','estado':'en_curso','creado_en':nueva},{'id':'c','estado':'completado','creado_en':vieja},{'id':'yo','estado':'en_curso','creado_en':vieja}]
            def update(self,tabla,i,v): self.cambios.append((i,v['estado']))
        cerrar_colgados(Base(),'yo'); self.assertEqual(Base.cambios,[('a','error')])

    def test_catalogos_no_son_fuente_primaria(self):
        self.assertFalse(es_primaria('https://openalex.org/W123'))
        self.assertFalse(es_primaria('https://pubmed.ncbi.nlm.nih.gov/123'))
        self.assertTrue(es_primaria('https://doi.org/10.1/test'))
        self.assertTrue(es_primaria('https://eur-lex.europa.eu/eli/reg/2024/1689/oj'))
        self.assertFalse(es_primaria('https://bcn.cl.evil.com/ley'))

if __name__=='__main__': unittest.main()

class Destinos(unittest.TestCase):
    def test_bloquea_redes_privadas_y_credenciales(self):
        from radar import validar_destino
        privado=lambda *a,**k:[(None,None,None,None,('127.0.0.1',80))]
        publico=lambda *a,**k:[(None,None,None,None,('1.1.1.1',443))]
        with self.assertRaises(ValueError): validar_destino('http://ejemplo.test/',privado)
        with self.assertRaises(ValueError): validar_destino('https://usuario:clave@ejemplo.test/',publico)
        with self.assertRaises(ValueError): validar_destino('https://ejemplo.test:8080/',publico)
        validar_destino('https://ejemplo.test/',publico)

class RedSegura(unittest.TestCase):
    def test_conecta_a_ip_validada_y_rechaza_redireccion_a_local(self):
        from radar import obtener_publico
        def resolver(host,port,**_):
            ip='127.0.0.1' if host=='interno.test' else '1.1.1.1'
            return [(None,None,None,None,(ip,port))]
        conexiones=[]
        class R:
            status=302;reason='Found'
            def getheader(self,name): return 'http://interno.test/' if name.lower()=='location' else None
            def read(self,n): return b''
        class C:
            def request(self,*a,**k): pass
            def getresponse(self): return R()
            def close(self): pass
        def fabrica(host,port,ip,https,timeout): conexiones.append((host,ip));return C()
        with self.assertRaises(ValueError): obtener_publico('https://publico.test/a',resolver=resolver,fabrica=fabrica)
        self.assertEqual(conexiones,[('publico.test','1.1.1.1')])
