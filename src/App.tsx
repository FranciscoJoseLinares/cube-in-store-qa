import { Fragment, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Box, ClipboardCheck, Database, LayoutDashboard, Lightbulb, Plus, Search, Settings, Trash2, TriangleAlert, Plug, Workflow, Tags, Info, Download, Upload, RotateCcw, Save, Check, ExternalLink, Table2, ChevronsDownUp, ChevronsUpDown, RefreshCw } from 'lucide-react'
import { catalogAdditions, fillCatalogInstructions } from './catalogAdditions'
import { AppsScriptSheetsAdapter, cubeQaSpreadsheet } from './services/sheetsAdapter'

type Status = 'Correcto' | 'Fallido' | 'Bloqueado' | 'Pendiente'
type View = 'Resumen' | 'Versiones' | 'Pruebas' | 'Incidencias' | 'Configuración'

type TestCase = {
  id: string
  area: string
  title: string
  steps: string
  expected: string
  basic: boolean
  groupPath?: string[]
  catalogImport?: string
  deleted?: { at: string; batch: string; label: string }
}

type CaseDraft = Pick<TestCase, 'title' | 'area' | 'steps' | 'expected' | 'basic'> & {
  subtestTitles: string[]
}

type CubeVersion = {
  id: string
  number: string
  date: string
  description: string
  status: 'En curso' | 'Validada' | 'Con incidencias'
  selectedGroups?: string[][]
}

type Execution = {
  id: number
  versionId: string
  caseId: string
  status: Status
  tester: string
  date: string
  failure: string
  comments: string
  improvement: boolean
  incidentPriority?: 'Baja' | 'Media' | 'Alta' | 'Crítica'
  incidentOwner?: string
  incidentState?: 'Abierta' | 'En revisión' | 'Resuelta'
}

const today = () => new Date().toISOString().slice(0, 10)
const recoveryPeriod = 30 * 24 * 60 * 60 * 1000

const initialCases: TestCase[] = [
  { id: 'ART-01', area: 'Artículos', title: 'Buscar artículo', steps: 'Buscar por nombre o referencia.', expected: 'Se muestra el artículo correcto.', basic: true },
  { id: 'ART-02', area: 'Artículos', title: 'Revisar precio y disponibilidad', steps: 'Abrir la ficha y revisar precio y stock.', expected: 'Los datos coinciden con la referencia.', basic: true },
  { id: 'CLI-01', area: 'Clientes', title: 'Abrir cuenta de cliente', steps: 'Buscar la cuenta y abrir su detalle.', expected: 'Se muestran pedidos asociados sin datos personales visibles.', basic: true },
  { id: 'PED-01', area: 'Pedidos', title: 'Crear pedido desde tienda', steps: 'Añadir artículos a la cesta y crear el pedido.', expected: 'El pedido queda asociado correctamente.', basic: true },
  { id: 'PED-02', area: 'Pedidos', title: 'Asignar casilla', steps: '1. Abrir un pedido de prueba recibido.\n2. Elegir una casilla disponible para la tienda activa.\n3. Confirmar la asignación.\n4. Volver a consultar el pedido y su ubicación.', expected: 'La casilla queda asociada al pedido correcto, aparece en el detalle y puede localizarse. No se asigna una casilla ocupada ni se modifica otro pedido.', basic: true, groupPath: ['Pedidos'] },
  { id: 'REC-01', area: 'Pedidos', title: 'Recepcionar pedido online', steps: 'Recibir el pedido y comprobar que queda disponible para asignar una casilla.', expected: 'El pedido recibido se muestra en la tienda activa y puede continuar el flujo de asignación.', basic: true, groupPath: ['Pedidos'] },
  { id: 'LOC-01', area: 'Pedidos', title: 'Localizar pedido en casilla', steps: 'Buscar el pedido y localizar la casilla asignada.', expected: 'La ubicación coincide con la recepcionada.', basic: true, groupPath: ['Pedidos'] },
  { id: 'ENT-01', area: 'Pedidos', title: 'Entregar pedido', steps: 'Localizar el pedido y completar la entrega.', expected: 'Se entrega y queda disponible correctamente.', basic: true, groupPath: ['Pedidos'] },
  { id: 'CIF-01', area: 'Cifras', title: 'Revisar cifras', steps: 'Consultar cifras con los mismos filtros.', expected: 'Los datos coinciden con la referencia conocida.', basic: false },
]

const initialVersions: CubeVersion[] = [
  { id: 'v-312', number: '3.12.0', date: '2026-11-26', description: 'Mejoras en recepción, asignación de casillas y entrega.', status: 'En curso' },
  { id: 'v-311', number: '3.11.0', date: '2026-11-14', description: 'Correcciones de disponibilidad y ajuste de cifras.', status: 'Validada' },
]

const initialExecutions: Execution[] = [
  { id: 1, versionId: 'v-312', caseId: 'REC-01', status: 'Correcto', tester: 'QA 1', date: '2026-11-26', failure: '', comments: '', improvement: false },
  { id: 2, versionId: 'v-312', caseId: 'LOC-01', status: 'Bloqueado', tester: 'QA 2', date: '2026-11-27', failure: 'La etiqueta de casilla no aparece en la tablet.', comments: 'Revisar con el equipo de tienda.', improvement: false },
  { id: 3, versionId: 'v-312', caseId: 'ART-02', status: 'Fallido', tester: 'QA 1', date: '2026-11-27', failure: 'Stock distinto al mostrado en caja.', comments: 'Posible problema de caché.', improvement: false },
  { id: 4, versionId: 'v-311', caseId: 'ENT-01', status: 'Correcto', tester: 'QA 2', date: '2026-11-14', failure: '', comments: '', improvement: true },
]

function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

function nextCaseId(cases: TestCase[]) {
  let number = 1
  while (cases.some((item) => item.id === `NUEVA-${String(number).padStart(2, '0')}`)) number++
  return `NUEVA-${String(number).padStart(2, '0')}`
}

function loadCases(): TestCase[] {
  const stored = readStored('cis-cases', initialCases)
  const saved = localStorage.getItem('cis-catalog-instructions-v1') ? stored
    : fillCatalogInstructions(stored)
  if (localStorage.getItem('cis-catalog-expanded-v2') || saved.some((item) => item.catalogImport === 'catalog-expanded-v1')) {
    const referenced = new Set(readStored('cis-executions', initialExecutions).map((item) => item.caseId))
    const orderFlowIds = new Set(['PED-02', 'REC-01', 'LOC-01', 'ENT-01'])
    const current = saved
      .filter((item) => !item.deleted || Date.now() - Date.parse(item.deleted.at) < recoveryPeriod || referenced.has(item.id))
      .map((item) => orderFlowIds.has(item.id) ? { ...item, area: 'Pedidos', groupPath: ['Pedidos'] } : item)
    if (!current.some((item) => item.id === 'PED-02' || item.title.toLocaleLowerCase('es') === 'asignar casilla')) {
      current.push(initialCases.find((item) => item.id === 'PED-02')!)
    }
    return current
  }

  const cases = saved.map((item) => item.title === 'Abrir cuenta de cliente' || item.title === 'Revisar cuenta de cliente'
    ? { ...item, title: 'Gestión del usuario', groupPath: ['Gestión del usuario'] }
    : item)
  for (const addition of catalogAdditions) {
    cases.push({ ...addition, id: nextCaseId(cases), basic: false, catalogImport: 'catalog-expanded-v1' })
  }
  return cases
}

function groupByPath<T>(items: T[], path: (item: T) => string[] | undefined): { label: string; items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const label = path(item)?.join(' / ') || 'Otras pruebas'
    const group = groups.get(label) || []
    group.push(item)
    groups.set(label, group)
  }
  return [...groups].map(([label, groupedItems]) => ({ label, items: groupedItems }))
}

function startsWithPath(path: string[] | undefined, prefix: string[]) {
  return Boolean(path && prefix.every((part, index) => path[index] === part))
}

function groupPaths(cases: TestCase[]): string[][] {
  const paths = new Map<string, string[]>()
  for (const item of cases) {
    for (let length = 1; length <= (item.groupPath?.length || 0); length++) {
      const path = item.groupPath!.slice(0, length)
      paths.set(JSON.stringify(path), path)
    }
  }
  return [...paths.values()]
}

type PathNode<T> = { name: string; path: string[]; items: T[]; children: PathNode<T>[] }

function buildPathTree<T>(items: T[], getPath: (item: T) => string[] | undefined): PathNode<T> {
  const root: PathNode<T> = { name: '', path: [], items: [], children: [] }
  for (const item of items) {
    let node = root
    for (const name of getPath(item) || []) {
      let child = node.children.find((entry) => entry.name === name)
      if (!child) {
        child = { name, path: [...node.path, name], items: [], children: [] }
        node.children.push(child)
      }
      node = child
    }
    node.items.push(item)
  }
  return root
}

function caseIdsForSelection(cases: TestCase[], caseId: string): string[] {
  const test = cases.find((item) => item.id === caseId)
  if (!test) return []
  const path = test.groupPath
  if (path && path[path.length - 1] === test.title) {
    return cases.filter((item) => startsWithPath(item.groupPath, path)).map((item) => item.id)
  }
  return [test.id]
}

function createCases(cases: TestCase[], draft: CaseDraft, parentPath: string[] = []): { items: TestCase[]; error?: string } {
  const { subtestTitles, ...fields } = draft
  const groupPath = subtestTitles.length ? [...parentPath, fields.title] : parentPath
  if (subtestTitles.length && groupPaths(cases).some((path) => JSON.stringify(path) === JSON.stringify(groupPath))) {
    return { items: [], error: 'Ya existe un grupo con ese nombre en este nivel.' }
  }
  const items: TestCase[] = []
  const add = (data: Omit<TestCase, 'id'>) => {
    items.push({ ...data, id: nextCaseId([...cases, ...items]) })
  }
  add({ ...fields, groupPath: groupPath.length ? groupPath : undefined })
  for (const title of subtestTitles) {
    add({ title, area: fields.area, steps: '', expected: '', basic: false, groupPath })
  }
  return { items }
}

function nextExecutionId(executions: Execution[]) {
  return Math.max(Date.now(), ...executions.map((item) => item.id + 1))
}

function pendingExecution(id: number, version: CubeVersion, caseId: string): Execution {
  return { id, versionId: version.id, caseId, status: 'Pendiente', tester: '', date: version.date, failure: '', comments: '', improvement: false, incidentPriority: 'Media', incidentOwner: '', incidentState: 'Abierta' }
}

type BackupData = { format: 'cube-in-store-qa'; version: 1; exportedAt: string; cases: TestCase[]; versions: CubeVersion[]; executions: Execution[] }

function isBackupData(value: unknown): value is BackupData {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<BackupData>
  return data.format === 'cube-in-store-qa' && data.version === 1 &&
    Array.isArray(data.cases) && data.cases.every((item) => item && typeof item.id === 'string' && typeof item.title === 'string') &&
    Array.isArray(data.versions) && data.versions.every((item) => item && typeof item.id === 'string' && typeof item.number === 'string') &&
    Array.isArray(data.executions) && data.executions.every((item) => item && typeof item.id === 'number' && typeof item.caseId === 'string')
}

function App() {
  const [view, setView] = useState<View>('Resumen')
  const [cases, setCases] = useState<TestCase[]>(loadCases)
  const [versions, setVersions] = useState<CubeVersion[]>(() => readStored('cis-versions', initialVersions))
  const [executions, setExecutions] = useState<Execution[]>(() => readStored('cis-executions', initialExecutions))
  const [caseQuery, setCaseQuery] = useState('')
  const [versionQuery, setVersionQuery] = useState('')

  useEffect(() => {
    localStorage.setItem('cis-cases', JSON.stringify(cases))
    localStorage.setItem('cis-catalog-instructions-v1', '1')
    if (cases.some((item) => item.catalogImport === 'catalog-expanded-v1')) localStorage.setItem('cis-catalog-expanded-v2', '1')
  }, [cases])
  useEffect(() => localStorage.setItem('cis-versions', JSON.stringify(versions)), [versions])
  useEffect(() => localStorage.setItem('cis-executions', JSON.stringify(executions)), [executions])

  const addCase = () => {
    setCases([...cases, { id: nextCaseId(cases), area: 'Nueva función', title: 'Nueva prueba', steps: '', expected: '', basic: false }])
  }

  const renameCase = (id: string, nextId: string) => {
    setCases(cases.map((item) => item.id === id ? { ...item, id: nextId } : item))
    setExecutions(executions.map((item) => item.caseId === id ? { ...item, caseId: nextId } : item))
  }

  const renameGroup = (oldPath: string[], newPath: string[]) => {
    setVersions(versions.map((version) => ({
      ...version,
      selectedGroups: version.selectedGroups?.map((path) => startsWithPath(path, oldPath) ? [...newPath, ...path.slice(oldPath.length)] : path),
    })))
  }

  const navItems = [
    ['Resumen', LayoutDashboard],
    ['Versiones', Box],
    ['Pruebas', ClipboardCheck],
    ['Incidencias', TriangleAlert],
  ] as const

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">C</div><div><strong>Cube QA</strong><span>Store testing</span></div></div>
        <nav aria-label="Navegación principal">
          {navItems.map(([label, Icon]) => (
            <button key={label} className={view === label ? 'nav-active' : ''} onClick={() => setView(label)} title={label}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <button className={view === 'Configuración' ? 'settings nav-active' : 'settings'} title="Configuración" onClick={() => setView('Configuración')}><Settings size={18} /><span>Configuración</span></button>
      </aside>

      <main>
        <header className="topbar">
          <div><p>CONTROL DE PRUEBAS</p><h1>{view}</h1></div>
          <div className="top-actions">
            {(view === 'Pruebas' || view === 'Versiones') && <label className="search"><Search size={17} /><input type="search" aria-label={view === 'Pruebas' ? 'Buscar pruebas' : 'Buscar versiones'} value={view === 'Pruebas' ? caseQuery : versionQuery} onChange={(event) => view === 'Pruebas' ? setCaseQuery(event.target.value) : setVersionQuery(event.target.value)} placeholder={view === 'Pruebas' ? 'Buscar pruebas' : 'Buscar versiones'} /></label>}
            {view === 'Pruebas' && <button className="primary" onClick={addCase}><Plus size={18} /> Nueva prueba</button>}
          </div>
        </header>

        {view === 'Resumen' && <Dashboard versions={versions} cases={cases.filter((item) => !item.deleted)} executions={executions} setView={setView} />}
        {view === 'Versiones' && <VersionsView versions={versions} setVersions={setVersions} cases={cases} setCases={setCases} executions={executions} setExecutions={setExecutions} query={versionQuery} clearQuery={() => setVersionQuery('')} />}
        {view === 'Pruebas' && <CasesView cases={cases} setCases={setCases} renameCase={renameCase} renameGroup={renameGroup} query={caseQuery} />}
        {view === 'Incidencias' && <IncidentsView executions={executions} versions={versions} cases={cases} setExecutions={setExecutions} />}
        {view === 'Configuración' && <SettingsView cases={cases} setCases={setCases} versions={versions} setVersions={setVersions} executions={executions} setExecutions={setExecutions} />}
      </main>
    </div>
  )
}

function StatusBadge({ status }: { status: Status }) {
  return <span className={`status status-${status.toLowerCase()}`}>{status}</span>
}

type SettingsSection = 'General' | 'Flujo de pedidos' | 'Catálogos' | 'Integraciones' | 'Datos' | 'Acerca de'

function SettingsView({ cases, setCases, versions, setVersions, executions, setExecutions }: {
  cases: TestCase[]
  setCases: (items: TestCase[]) => void
  versions: CubeVersion[]
  setVersions: (items: CubeVersion[]) => void
  executions: Execution[]
  setExecutions: (items: Execution[]) => void
}) {
  const [section, setSection] = useState<SettingsSection>('General')
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState(false)
  const [storeName, setStoreName] = useState(() => readStored('cis-store-name', 'TIENDA'))
  const [zone, setZone] = useState(() => readStored('cis-store-zone', ''))
  const [language, setLanguage] = useState(() => readStored('cis-language', 'Español'))
  const [timezone, setTimezone] = useState(() => readStored('cis-timezone', 'Europe/Madrid'))
  const [compact, setCompact] = useState(() => readStored('cis-compact-layout', true))
  const [googleSheet, setGoogleSheet] = useState<string>(() => readStored('cis-google-sheet-url', cubeQaSpreadsheet.url))
  const [appsScriptEndpoint, setAppsScriptEndpoint] = useState<string>(() => readStored('cis-apps-script-endpoint', ''))
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'success' | 'error'>(() => readStored('cis-last-sync-error', '') ? 'error' : 'idle')
  const [syncMessage, setSyncMessage] = useState(() => readStored('cis-last-sync-error', '') || readStored('cis-last-sync-at', ''))
  const [dataError, setDataError] = useState('')

  const menu: { label: SettingsSection; icon: typeof Settings; description: string }[] = [
    { label: 'General', icon: Settings, description: 'Aplicación y tienda' },
    { label: 'Flujo de pedidos', icon: Workflow, description: 'Estados y tiempos' },
    { label: 'Catálogos', icon: Tags, description: 'Pruebas y motivos' },
    { label: 'Integraciones', icon: Plug, description: 'Google Sheets' },
    { label: 'Datos', icon: Database, description: 'Copias y almacenamiento' },
    { label: 'Acerca de', icon: Info, description: 'Versión y soporte' },
  ]

  const markDirty = () => {
    setDirty(true)
    setSaved(false)
  }

  const save = () => {
    localStorage.setItem('cis-store-name', JSON.stringify(storeName))
    localStorage.setItem('cis-store-zone', JSON.stringify(zone))
    localStorage.setItem('cis-language', JSON.stringify(language))
    localStorage.setItem('cis-timezone', JSON.stringify(timezone))
    localStorage.setItem('cis-compact-layout', JSON.stringify(compact))
    localStorage.setItem('cis-google-sheet-url', JSON.stringify(googleSheet))
    localStorage.setItem('cis-apps-script-endpoint', JSON.stringify(appsScriptEndpoint))
    setDirty(false)
    setSaved(true)
  }

  const cancelChanges = () => {
    setStoreName(readStored('cis-store-name', 'TIENDA'))
    setZone(readStored('cis-store-zone', ''))
    setLanguage(readStored('cis-language', 'Español'))
    setTimezone(readStored('cis-timezone', 'Europe/Madrid'))
    setCompact(readStored('cis-compact-layout', true))
    setGoogleSheet(readStored('cis-google-sheet-url', cubeQaSpreadsheet.url))
    setAppsScriptEndpoint(readStored('cis-apps-script-endpoint', ''))
    setDirty(false)
    setSaved(false)
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty) return
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const syncNow = async () => {
    setSyncState('syncing')
    setSyncMessage('')
    try {
      await new AppsScriptSheetsAdapter(appsScriptEndpoint.trim()).sync({ cases, versions, executions })
      const syncedAt = new Date().toLocaleString('es-ES')
      localStorage.setItem('cis-last-sync-at', JSON.stringify(syncedAt))
      localStorage.removeItem('cis-last-sync-error')
      setSyncState('success')
      setSyncMessage(syncedAt)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo sincronizar con Google Sheets.'
      localStorage.setItem('cis-last-sync-error', JSON.stringify(message))
      setSyncState('error')
      setSyncMessage(message)
    }
  }

  const exportData = () => {
    const backup: BackupData = { format: 'cube-in-store-qa', version: 1, exportedAt: new Date().toISOString(), cases, versions, executions }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `cube-qa-backup-${today()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const importData = async (file?: File) => {
    if (!file) return
    setDataError('')
    try {
      const data: unknown = JSON.parse(await file.text())
      if (!isBackupData(data)) throw new Error('El archivo no tiene un formato de copia válido.')
      if (!window.confirm(`Importar ${data.cases.length} pruebas, ${data.versions.length} versiones y ${data.executions.length} ejecuciones? Los datos actuales se sustituirán.`)) return
      setCases(data.cases)
      setVersions(data.versions)
      setExecutions(data.executions)
      setSaved(true)
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'No se pudo leer la copia.')
    }
  }

  const restoreDemo = () => {
    if (!window.confirm('¿Restaurar los datos de demostración? Se sustituirán las pruebas, versiones y ejecuciones actuales.')) return
    setCases(fillCatalogInstructions(initialCases))
    setVersions(initialVersions)
    setExecutions(initialExecutions)
    localStorage.removeItem('cis-catalog-expanded-v2')
  }

  const clearData = () => {
    if (!window.confirm('¿Borrar todos los datos locales? Exporta primero una copia si necesitas recuperarlos.')) return
    setCases([])
    setVersions([])
    setExecutions([])
    setSaved(true)
  }

  const titleBySection: Record<SettingsSection, string> = {
    'General': 'Configuración general',
    'Flujo de pedidos': 'Flujo de pedidos',
    'Catálogos': 'Catálogos',
    'Integraciones': 'Integraciones',
    'Datos': 'Datos locales',
    'Acerca de': 'Acerca de Cube QA',
  }

  return (
    <div className="content settings-layout">
      <aside className="settings-menu panel" aria-label="Secciones de configuración">
        <span className="eyebrow">CONFIGURACIÓN</span>
        <nav>
          {menu.map(({ label, icon: Icon, description }) => (
            <button key={label} className={section === label ? 'settings-menu-active' : ''} onClick={() => setSection(label)}>
              <span className="settings-menu-icon"><Icon size={17} /></span>
              <span><strong>{label}</strong><small>{description}</small></span>
            </button>
          ))}
        </nav>
      </aside>

      <section className="settings-content panel">
        <div className="settings-head">
          <div><span className="eyebrow">PREFERENCIAS</span><h2>{titleBySection[section]}</h2></div>
          {saved && <span className="saved-message"><Check size={15} /> Cambios guardados</span>}
        </div>

        {section === 'General' && (
          <div className="settings-section">
            <div className="settings-card">
              <div className="settings-card-head"><div><h3>Identidad de la tienda</h3><p>Información usada para organizar la actividad local.</p></div></div>
              <div className="settings-form-grid">
                <label>Nombre o código de tienda<input value={storeName} onChange={(event) => { setStoreName(event.target.value); markDirty() }} placeholder="Ej. TIENDA" /></label>
                <label>Zona o ubicación<input value={zone} onChange={(event) => { setZone(event.target.value); markDirty() }} placeholder="Ej. Madrid Sur" /></label>
              </div>
            </div>
            <div className="settings-card">
              <div className="settings-card-head"><div><h3>Idioma y formato</h3><p>Configuración de presentación de la aplicación.</p></div></div>
              <div className="settings-form-grid">
                <label>Idioma<select value={language} onChange={(event) => { setLanguage(event.target.value); markDirty() }}><option>Español</option><option>English</option><option>Français</option></select></label>
                <label>Zona horaria<select value={timezone} onChange={(event) => { setTimezone(event.target.value); markDirty() }}><option>Europe/Madrid</option><option>Europe/Paris</option><option>Europe/London</option></select></label>
              </div>
            </div>
            <div className="settings-card compact-card">
              <div><h3>Diseño compacto</h3><p>Reduce espacios para tabletas y pantallas operativas.</p></div>
              <label className="switch"><input type="checkbox" checked={compact} onChange={(event) => { setCompact(event.target.checked); markDirty() }} /><span /></label>
            </div>
          </div>
        )}

        {section === 'Flujo de pedidos' && (
          <div className="settings-section">
            <div className="settings-card">
              <div className="settings-card-head"><div><h3>Estados del pedido</h3><p>Define el recorrido operativo que se sigue en tienda.</p></div></div>
              <div className="order-flow" aria-label="Estados del flujo de pedidos">
                {[
                  ['1', 'Recibido', 'Pedido localizado'],
                  ['2', 'Casilla asignada', 'Ubicación reservada'],
                  ['3', 'Pedido localizado', 'Artículo encontrado'],
                  ['4', 'Entregado', 'Pedido completado'],
                ].map(([number, title, subtitle], index) => (
                  <Fragment key={number}>
                    <div className="flow-step"><span>{number}</span><strong>{title}</strong><small>{subtitle}</small></div>
                    {index < 3 && <i aria-hidden="true">›</i>}
                  </Fragment>
                ))}
              </div>
            </div>
            <div className="settings-card">
              <div className="settings-card-head"><div><h3>Objetivos operativos</h3><p>Tiempos de referencia para supervisar el flujo.</p></div></div>
              <div className="settings-form-grid">
                <label>Asignar casilla<input type="number" defaultValue="10" onChange={markDirty} /><small>minutos</small></label>
                <label>Completar entrega<input type="number" defaultValue="15" onChange={markDirty} /><small>minutos</small></label>
              </div>
            </div>
          </div>
        )}

        {section === 'Catálogos' && (
          <div className="settings-section">
            <div className="catalog-config-grid">
              {[
                ['Pruebas básicas', 'Incluidas automáticamente en nuevas versiones', '18'],
                ['Tipos de incidencia', 'Motivos disponibles al registrar resultados', '6'],
                ['Ideas de mejora', 'Sugerencias vinculadas a ejecuciones', '9'],
                ['Versiones', 'Histórico y checklist asociado', '2'],
              ].map(([title, description, count]) => (
                <button className="catalog-config-card" key={title} onClick={markDirty}>
                  <span><strong>{title}</strong><small>{description}</small></span><b>{count}</b>
                </button>
              ))}
            </div>
          </div>
        )}

        {section === 'Integraciones' && (
          <div className="settings-section">
            <div className="integration-card">
              <div className="integration-logo"><Plug size={20} /></div>
              <div className="integration-info"><div><h3>Google Sheets</h3><span className="status status-correcto">Hoja asociada</span></div><p>{cubeQaSpreadsheet.title}. Pendiente de activar la sincronización mediante un endpoint seguro.</p></div>
              <a className="sheet-open-link" href={cubeQaSpreadsheet.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Abrir</a>
            </div>
            <div className="settings-card">
              <div className="settings-card-head"><div><h3>Hoja asociada</h3><p>Todas las áreas de la aplicación tienen su pestaña correspondiente. No se guardan credenciales en el navegador.</p></div></div>
              <label className="sheet-url">URL de la base de datos<input value={cubeQaSpreadsheet.url} readOnly /></label>
              <label className="sheet-url">Endpoint de Google Apps Script<input type="url" value={appsScriptEndpoint} onChange={(event) => { setAppsScriptEndpoint(event.target.value); markDirty() }} placeholder="https://script.google.com/macros/s/.../exec" /></label>
              <div className="sheet-mapping">
                <div><strong>Versiones</strong><span>{cubeQaSpreadsheet.tables.versions}</span></div>
                <div><strong>Catálogo de pruebas</strong><span>{cubeQaSpreadsheet.tables.testCases}</span></div>
                <div><strong>Ejecuciones</strong><span>{cubeQaSpreadsheet.tables.executions}</span></div>
                <div><strong>Incidencias y mejoras</strong><span>{cubeQaSpreadsheet.tables.incidents}</span></div>
              </div>
              <div className="sync-controls">
                <button className="secondary-action" disabled={syncState === 'syncing' || !appsScriptEndpoint.trim()} onClick={syncNow}><RefreshCw className={syncState === 'syncing' ? 'spin' : ''} size={16} /> {syncState === 'syncing' ? 'Sincronizando…' : 'Sincronizar ahora'}</button>
                <span className={`sync-message sync-${syncState}`}>{syncState === 'success' ? `Última sincronización: ${syncMessage}` : syncState === 'error' ? syncMessage : appsScriptEndpoint ? 'Endpoint configurado' : 'Añade un endpoint autorizado para activar la sincronización.'}</span>
              </div>
            </div>
          </div>
        )}

        {section === 'Datos' && (
          <div className="settings-section">
            <div className="storage-banner"><Database size={20} /><div><strong>Guardado local automático</strong><span>Pruebas, versiones y ejecuciones se guardan automáticamente en este navegador.</span></div><b>{versions.length} versiones</b></div>
            <a className="sheet-access-card" href={cubeQaSpreadsheet.url} target="_blank" rel="noreferrer">
              <span className="sheet-access-icon"><Table2 size={21} /></span>
              <span><strong>Abrir base de datos en Google Sheets</strong><small>{cubeQaSpreadsheet.title} · 4 pestañas asociadas</small></span>
              <ExternalLink size={17} />
            </a>
            <div className="data-actions">
              <button onClick={exportData}><Download size={18} /><span><strong>Exportar datos</strong><small>Descargar una copia JSON</small></span></button>
              <label className="data-action-button"><Upload size={18} /><span><strong>Importar datos</strong><small>Restaurar desde una copia</small></span><input type="file" accept="application/json,.json" onChange={(event) => { void importData(event.target.files?.[0]); event.target.value = '' }} /></label>
              <button onClick={restoreDemo}><RotateCcw size={18} /><span><strong>Restaurar demostración</strong><small>Recuperar datos de ejemplo</small></span></button>
              <button className="danger-action" onClick={clearData}><Trash2 size={18} /><span><strong>Borrar datos locales</strong><small>Eliminar toda la información</small></span></button>
            </div>
            {dataError && <p className="form-error" role="alert">{dataError}</p>}
          </div>
        )}

        {section === 'Acerca de' && (
          <div className="settings-section">
            <div className="about-card">
              <div className="brand-mark">C</div>
              <div><h3>Cube QA</h3><p>Aplicación de pruebas para Cube in Store.</p></div>
              <span className="status status-correcto">Versión 0.1.0</span>
            </div>
            <div className="settings-card"><div className="settings-card-head"><div><h3>Información</h3><p>Estado general de la aplicación.</p></div></div><dl className="about-list"><div><dt>Persistencia</dt><dd>LocalStorage</dd></div><div><dt>Integración</dt><dd>{appsScriptEndpoint ? 'Endpoint configurado' : 'Hoja asociada, sincronización pendiente'}</dd></div><div><dt>Entorno</dt><dd>Web de pruebas</dd></div></dl></div>
          </div>
        )}

        {section !== 'Acerca de' && (
          <div className="settings-footer">
            <button className="secondary-action" disabled={!dirty} onClick={cancelChanges}>Cancelar</button>
            <button className="primary" disabled={!dirty} onClick={save}><Save size={16} /> Guardar cambios</button>
          </div>
        )}
      </section>
    </div>
  )
}

function ChecklistStatus({ executions }: { executions: Execution[] }) {
  const correct = executions.filter((item) => item.status === 'Correcto').length
  const state = executions.length === 0 ? 'Sin pruebas'
    : executions.some((item) => item.status === 'Fallido' || item.status === 'Bloqueado') ? 'No OK'
      : correct === executions.length ? 'OK' : 'Pendiente'
  const tone = state === 'OK' ? 'correcto' : state === 'No OK' ? 'fallido' : 'pendiente'
  return <span className="checklist-status"><span className={`status status-${tone}`}>{state}</span><small>{correct}/{executions.length} OK</small></span>
}

function Dashboard({ versions, cases, executions, setView }: { versions: CubeVersion[]; cases: TestCase[]; executions: Execution[]; setView: (view: View) => void }) {
  const active = [...versions].sort((a, b) => b.date.localeCompare(a.date))[0]
  const activeExecutions = active ? executions.filter((item) => item.versionId === active.id) : []
  const correct = activeExecutions.filter((item) => item.status === 'Correcto').length
  const failed = activeExecutions.filter((item) => item.status === 'Fallido').length
  const blocked = activeExecutions.filter((item) => item.status === 'Bloqueado').length
  const pending = activeExecutions.filter((item) => item.status === 'Pendiente').length
  const total = activeExecutions.length
  const progress = total ? Math.round(((total - pending) / total) * 100) : 0

  return (
    <div className="content">
      <section className="hero-strip">
        <div><span className="eyebrow">VERSIÓN ACTIVA</span><h2>{active?.number || 'Sin versiones'}</h2><p>{active?.description || 'Crea una versión para comenzar.'}</p></div>
        <div className="version-progress"><div><span>Progreso</span><strong>{progress}%</strong></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>
      </section>
      <section className="metrics">
        <Metric label="Correctas" value={correct} tone="green" />
        <Metric label="Fallidas" value={failed} tone="red" />
        <Metric label="Bloqueadas" value={blocked} tone="amber" />
        <Metric label="Pendientes" value={pending} tone="blue" />
      </section>
      <section className="grid-two">
        <div className="panel">
          <div className="panel-head"><div><span className="eyebrow">ACTIVIDAD</span><h3>Últimas ejecuciones</h3></div><button onClick={() => setView('Versiones')}>Ver versión</button></div>
          <div className="table"><div className="tr th"><span>Prueba</span><span>Versión</span><span>Estado</span></div>
            {[...activeExecutions].reverse().slice(0, 6).map((item) => (
              <div className="tr" key={item.id}>
                <span><strong>{item.caseId}</strong></span>
                <span>{versions.find((version) => version.id === item.versionId)?.number}</span>
                <span><StatusBadge status={item.status} /></span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><div><span className="eyebrow">CATÁLOGO</span><h3>Pruebas disponibles</h3></div><span className="count">{cases.length} casos</span></div>
          <AreaBar label="Pruebas básicas" value={cases.filter((item) => item.basic).length} />
          <AreaBar label="Pruebas específicas" value={cases.filter((item) => !item.basic).length} />
          <AreaBar label="Incidencias abiertas" value={executions.filter((item) => item.status === 'Fallido' || item.status === 'Bloqueado').length} />
        </div>
      </section>
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="metric"><span className={`metric-dot ${tone}`} /><div><strong>{value}</strong><span>{label}</span></div></div>
}

function AreaBar({ label, value }: { label: string; value: number }) {
  return <div className="area-row"><div><span>{label}</span><strong>{value}</strong></div><div className="area-track"><span style={{ width: `${Math.min(100, value * 12)}%` }} /></div></div>
}

function VersionsView({ versions, setVersions, cases, setCases, executions, setExecutions, query, clearQuery }: {
  versions: CubeVersion[]
  setVersions: (items: CubeVersion[]) => void
  cases: TestCase[]
  setCases: (items: TestCase[]) => void
  executions: Execution[]
  setExecutions: (items: Execution[]) => void
  query: string
  clearQuery: () => void
}) {
  const [selectedId, setSelectedId] = useState(versions[0]?.id || '')
  const [adding, setAdding] = useState(false)
  const [draftNumber, setDraftNumber] = useState('')
  const [draftDate, setDraftDate] = useState(today())
  const [draftDescription, setDraftDescription] = useState('')
  const [addingCase, setAddingCase] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'Todos' | CubeVersion['status']>('Todos')
  const [executionFilter, setExecutionFilter] = useState<'Todas' | Status>('Todas')

  const filteredVersions = [...versions].filter((version) =>
    (statusFilter === 'Todos' || version.status === statusFilter) &&
    `${version.number} ${version.date} ${version.description}`.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es')),
  ).sort((a, b) => b.date.localeCompare(a.date))
  const selected = filteredVersions.find((item) => item.id === selectedId) || filteredVersions[0]
  const selectedExecutions = selected ? executions.filter((item) => item.versionId === selected.id) : []
  const checklistExecutions = selectedExecutions.filter((item) => executionFilter === 'Todas' || item.status === executionFilter)
  const completedCount = selectedExecutions.filter((item) => item.status !== 'Pendiente').length
  const coverage = selectedExecutions.length ? Math.round((completedCount / selectedExecutions.length) * 100) : 0
  const availableCases = cases.filter((item) => !item.deleted)
  const paths = groupPaths(availableCases)

  useEffect(() => {
    setAddingCase(false)
  }, [selected?.id])

  const addVersion = () => {
    if (!draftNumber.trim()) return
    const id = `v-${Date.now()}`
    const version: CubeVersion = { id, number: draftNumber.trim(), date: draftDate, description: draftDescription.trim(), status: 'En curso' }
    const firstExecutionId = nextExecutionId(executions)
    const basicIds = [...new Set(availableCases.filter((item) => item.basic).flatMap((item) => caseIdsForSelection(availableCases, item.id)))]
    const newExecutions = basicIds.map((caseId, index) => pendingExecution(firstExecutionId + index, version, caseId))
    setVersions([version, ...versions])
    setExecutions([...executions, ...newExecutions])
    setSelectedId(id)
    clearQuery()
    setStatusFilter('Todos')
    setAddingCase(false)
    setAdding(false)
    setDraftNumber('')
    setDraftDate(today())
    setDraftDescription('')
  }

  const updateVersion = (patch: Partial<CubeVersion>) => {
    if (!selected) return
    if (patch.status === 'Validada') {
      const invalid = selectedExecutions.some((item) => item.status === 'Fallido' || item.status === 'Bloqueado' || item.status === 'Pendiente')
      if (invalid) {
        window.alert('No se puede validar la versión mientras haya pruebas pendientes, fallidas o bloqueadas.')
        return
      }
    }
    setVersions(versions.map((item) => item.id === selected.id ? { ...item, ...patch } : item))
  }

  const updateExecution = (id: number, patch: Partial<Execution>) => {
    const updated = executions.map((item) => item.id === id ? { ...item, ...patch } : item)
    setExecutions(updated)
    if (selected && patch.status) {
      const hasIncident = updated.some((item) => item.versionId === selected.id && (item.status === 'Fallido' || item.status === 'Bloqueado'))
      setVersions(versions.map((item) => item.id === selected.id
        ? { ...item, status: hasIncident ? 'Con incidencias' : item.status === 'Con incidencias' ? 'En curso' : item.status }
        : item))
    }
  }

  const addCaseToVersion = (value: string) => {
    if (!selected) return
    const path = value.startsWith('group:') ? paths.find((item) => JSON.stringify(item) === value.slice(6)) : undefined
    const ids = path ? availableCases.filter((item) => startsWithPath(item.groupPath, path)).map((item) => item.id) : caseIdsForSelection(availableCases, value)
    const missingIds = ids.filter((id) => !selectedExecutions.some((item) => item.caseId === id))
    const firstId = nextExecutionId(executions)
    if (path && !selected.selectedGroups?.some((group) => JSON.stringify(group) === JSON.stringify(path))) {
      updateVersion({ selectedGroups: [...(selected.selectedGroups || []), path] })
    }
    setExecutions([...executions, ...missingIds.map((id, index) => pendingExecution(firstId + index, selected, id))])
  }

  const createCaseForVersion = (draft: CaseDraft): string | undefined => {
    if (!selected) return 'Selecciona una versión.'
    const { items, error } = createCases(cases, draft)
    if (error) return error
    setCases([...cases, ...items])
    const firstId = nextExecutionId(executions)
    setExecutions([...executions, ...items.map((item, index) => pendingExecution(firstId + index, selected, item.id))])
    setAddingCase(false)
  }

  const deleteVersion = () => {
    if (!selected || !window.confirm(`¿Eliminar la versión ${selected.number} y todos sus resultados? No se podrán recuperar.`)) return
    const remaining = versions.filter((item) => item.id !== selected.id)
    setVersions(remaining)
    setExecutions(executions.filter((item) => item.versionId !== selected.id))
    setSelectedId(remaining[0]?.id || '')
    setAddingCase(false)
  }

  const deleteFromVersion = (ids: string[], label: string, groupPath?: string[]) => {
    if (!selected) return
    const affected = selectedExecutions.filter((item) => ids.includes(item.caseId))
    if (!affected.length || !window.confirm(`¿Eliminar "${label}" de la versión ${selected.number}? Se borrarán ${affected.length} prueba(s) y sus resultados, incluidas sus subpruebas. El catálogo no se modificará.`)) return
    setExecutions(executions.filter((item) => item.versionId !== selected.id || !ids.includes(item.caseId)))
    if (groupPath) updateVersion({ selectedGroups: selected.selectedGroups?.filter((path) => !startsWithPath(path, groupPath)) })
  }

  return (
    <div className="content version-layout">
      <section className="panel version-sidebar">
        <div className="panel-head"><div><span className="eyebrow">HISTÓRICO</span><h3>Versiones</h3></div><button className="icon-button" aria-label="Añadir versión" onClick={() => setAdding(true)}><Plus size={17} /></button></div>
        {adding && <div className="new-version"><input autoFocus value={draftNumber} onChange={(event) => setDraftNumber(event.target.value)} placeholder="Ej. 3.13.0" /><input type="date" value={draftDate} onChange={(event) => setDraftDate(event.target.value)} /><textarea value={draftDescription} onChange={(event) => setDraftDescription(event.target.value)} placeholder="Novedades de esta versión" /><div><button onClick={() => setAdding(false)}>Cancelar</button><button className="primary" onClick={addVersion}>Crear</button></div></div>}
        <label className="version-filter">Estado de la versión<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as typeof statusFilter); setAddingCase(false) }}><option>Todos</option><option>En curso</option><option>Validada</option><option>Con incidencias</option></select></label>
        <div className="version-list">{filteredVersions.map((version) => <button key={version.id} className={`version-nav ${selected?.id === version.id ? 'active' : ''}`} onClick={() => { setSelectedId(version.id); setAddingCase(false) }}><span><strong>{version.number}</strong><small>{version.date} · {version.status}</small></span><i aria-hidden="true" className={`status-dot ${version.status.toLowerCase().replace(' ', '-')}`} /></button>)}</div>
        {filteredVersions.length === 0 && <div className="empty-state">{versions.length ? 'No hay versiones que coincidan con los filtros.' : 'Todavía no hay versiones.'}</div>}
      </section>

      {selected && <section className="panel version-detail">
        <div className="panel-head version-head">
          <div><span className="eyebrow">VERSIÓN</span><input className="version-title" value={selected.number} onChange={(event) => updateVersion({ number: event.target.value })} /></div>
          <div className="version-head-actions"><select value={selected.status} onChange={(event) => updateVersion({ status: event.target.value as CubeVersion['status'] })}><option>En curso</option><option>Validada</option><option>Con incidencias</option></select><button type="button" className="delete-button" onClick={deleteVersion}><Trash2 size={16} /> Eliminar versión</button></div>
        </div>
        <div className="coverage-strip"><div><span>Cobertura de ejecución</span><strong>{coverage}% · {completedCount}/{selectedExecutions.length}</strong></div><div className="progress-track"><span style={{ width: `${coverage}%` }} /></div></div>
        <div className="version-fields"><label>Fecha de publicación<input type="date" value={selected.date} onChange={(event) => updateVersion({ date: event.target.value })} /></label></div>
        <label className="description-field">Novedades<textarea value={selected.description} onChange={(event) => updateVersion({ description: event.target.value })} placeholder="Describe las novedades de esta versión" /></label>

        <details className="checklist-disclosure" key={selected.id}>
          <summary className="checklist-summary"><span><span className="eyebrow">CHECKLIST</span><strong>Pruebas de la versión</strong></span><ChecklistStatus executions={selectedExecutions} /></summary>
        <div className="checklist-head"><div className="checklist-actions"><label>Mostrar pruebas<select value={executionFilter} onChange={(event) => setExecutionFilter(event.target.value as typeof executionFilter)}><option>Todas</option><option>Pendiente</option><option>Correcto</option><option>Fallido</option><option>Bloqueado</option></select></label><label> Añadir prueba desde catálogo
          <select value="" onChange={(event) => addCaseToVersion(event.target.value)}>
            <option value="" disabled>Seleccionar...</option>
            <optgroup label="Añadir grupo completo">
              {paths.filter((path) => {
                const hasMissing = availableCases.some((item) => startsWithPath(item.groupPath, path) && !selectedExecutions.some((execution) => execution.caseId === item.id))
                const grouped = selected.selectedGroups?.some((group) => startsWithPath(path, group)) || availableCases.some((item) => JSON.stringify(item.groupPath) === JSON.stringify(path) && item.title === path[path.length - 1] && selectedExecutions.some((execution) => execution.caseId === item.id))
                return hasMissing || !grouped
              }).map((path) => <option key={JSON.stringify(path)} value={`group:${JSON.stringify(path)}`}>{path.join(' / ')} · todas las subpruebas</option>)}
            </optgroup>
            {groupByPath(availableCases.filter((item) => caseIdsForSelection(availableCases, item.id).some((id) => !selectedExecutions.some((execution) => execution.caseId === id))), (item) => item.groupPath).map((group) => <optgroup key={group.label} label={group.label}>
              {group.items.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.title}{item.basic ? ' (básica)' : ''}</option>)}
            </optgroup>)}
          </select>
        </label><button className="primary" type="button" onClick={() => setAddingCase(true)} disabled={addingCase}><Plus size={16} /> Nueva prueba</button></div></div>

        {addingCase && <NewCaseForm onSave={createCaseForVersion} onCancel={() => setAddingCase(false)} />}

        <div className="checklist">
          <Checklist executions={checklistExecutions} cases={cases} selectedGroups={selected.selectedGroups || []} updateExecution={updateExecution} deleteFromVersion={deleteFromVersion} />
          {checklistExecutions.length === 0 && <div className="empty-state">{selectedExecutions.length ? 'No hay pruebas con el estado seleccionado.' : 'Añade pruebas desde el catálogo para comenzar el checklist.'}</div>}
        </div>
        </details>
      </section>}
    </div>
  )
}

function Checklist({ executions, cases, selectedGroups, updateExecution, deleteFromVersion }: {
  executions: Execution[]
  cases: TestCase[]
  selectedGroups: string[][]
  updateExecution: (id: number, patch: Partial<Execution>) => void
  deleteFromVersion: (ids: string[], label: string, groupPath?: string[]) => void
}) {
  const findCase = (execution: Execution) => cases.find((item) => item.id === execution.caseId)
  const root = buildPathTree(executions, (execution) => findCase(execution)?.groupPath)

  const renderExecution = (execution: Execution, children: ReactNode[] = [], descendants: Execution[] = []): ReactNode => {
    const testCase = findCase(execution)
    return <article className={`check-row${children.length ? ' check-parent' : ''}`} key={execution.id}>
      <div className="check-main"><span className="case-code">{execution.caseId}</span><div><strong>{testCase?.title || 'Prueba no encontrada'}</strong><small>{testCase?.area} · {testCase?.basic ? 'Básica para nuevas versiones' : 'Prueba adicional'}{testCase?.deleted ? ' · Eliminada del catálogo' : ''}</small>{testCase && <details><summary>Ver pasos y resultado esperado</summary><p><strong>Pasos:</strong> {testCase.steps || 'Sin definir'}</p><p><strong>Resultado esperado:</strong> {testCase.expected || 'Sin definir'}</p></details>}</div><button type="button" className="delete-icon" aria-label={`Eliminar ${testCase?.title || execution.caseId} de la versión`} title="Eliminar de la versión" onClick={() => deleteFromVersion(testCase ? caseIdsForSelection(cases, testCase.id) : [execution.caseId], testCase?.title || execution.caseId, testCase?.groupPath?.[testCase.groupPath.length - 1] === testCase?.title ? testCase?.groupPath : undefined)}><Trash2 size={16} /></button></div>
      <select aria-label={`Estado de ${testCase?.title || execution.caseId}`} className={`status-select status-select-${execution.status.toLowerCase()}`} value={execution.status} onChange={(event) => updateExecution(execution.id, { status: event.target.value as Status })}><option>Pendiente</option><option>Correcto</option><option>Fallido</option><option>Bloqueado</option></select>
      {(execution.status === 'Fallido' || execution.status === 'Bloqueado') && <textarea className="failure-field" value={execution.failure} onChange={(event) => updateExecution(execution.id, { failure: event.target.value })} placeholder="Descripción del fallo o bloqueo" />}
      <textarea className="comment-field" value={execution.comments} onChange={(event) => updateExecution(execution.id, { comments: event.target.value })} placeholder="Comentarios o ideas (opcional)" />
      {children.length > 0 && <details className="subtests-disclosure"><summary className="subtests-summary"><strong>Subpruebas</strong><ChecklistStatus executions={descendants} /></summary><div className="check-children">{children}</div></details>}
    </article>
  }

  const renderNode = (node: PathNode<Execution>): ReactNode => {
    const parent = node.items.find((execution) => findCase(execution)?.title === node.name)
    const children = [...node.items.filter((execution) => execution !== parent).map((execution) => renderExecution(execution)), ...node.children.map(renderNode)]
    const collect = (child: PathNode<Execution>): Execution[] => [...child.items, ...child.children.flatMap(collect)]
    const descendants = [...node.items.filter((execution) => execution !== parent), ...node.children.flatMap(collect)]
    if (parent) return renderExecution(parent, children, descendants)
    if (selectedGroups.some((path) => startsWithPath(node.path, path))) {
      return <details className="check-group-container" key={JSON.stringify(node.path)}><summary className="subtests-summary"><strong>{node.name}</strong><ChecklistStatus executions={descendants} /></summary><div className="group-heading"><span className="subtests-label">Subpruebas</span><button type="button" className="delete-icon" aria-label={`Eliminar grupo ${node.name} de la versión`} title="Eliminar grupo de la versión" onClick={() => deleteFromVersion(cases.filter((item) => startsWithPath(item.groupPath, node.path)).map((item) => item.id), node.name, node.path)}><Trash2 size={16} /></button></div><div className="check-children">{children}</div></details>
    }
    return <Fragment key={JSON.stringify(node.path)}>{children}</Fragment>
  }

  return <>{root.items.map((execution) => renderExecution(execution))}{root.children.map(renderNode)}</>
}

function NewCaseForm({ onSave, onCancel, context = 'para esta versión' }: { onSave: (draft: CaseDraft) => string | undefined; onCancel: () => void; context?: string }) {
  const [title, setTitle] = useState('')
  const [area, setArea] = useState('')
  const [steps, setSteps] = useState('')
  const [expected, setExpected] = useState('')
  const [basic, setBasic] = useState(false)
  const [subtests, setSubtests] = useState('')
  const [error, setError] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      setError('Introduce el nombre de la prueba.')
      return
    }
    const message = onSave({ title: title.trim(), area: area.trim(), steps: steps.trim(), expected: expected.trim(), basic, subtestTitles: subtests.split('\n').map((item) => item.trim()).filter(Boolean) })
    if (message) setError(message)
  }

  return <form className="new-case-form" onSubmit={submit}>
    <h4>Nueva prueba {context}</h4>
    <p>Se guardará en el catálogo para poder reutilizarla.</p>
    <div className="new-case-fields">
      <label>Nombre de la prueba <input autoFocus value={title} onChange={(event) => { setTitle(event.target.value); setError('') }} required /></label>
      <label>Área <input value={area} onChange={(event) => setArea(event.target.value)} /></label>
      <label>Pasos <textarea value={steps} onChange={(event) => setSteps(event.target.value)} /></label>
      <label>Resultado esperado <textarea value={expected} onChange={(event) => setExpected(event.target.value)} /></label>
      <label>Subpruebas (una por línea, opcional) <textarea value={subtests} onChange={(event) => setSubtests(event.target.value)} /></label>
    </div>
    <label className="new-case-basic"><input type="checkbox" checked={basic} onChange={(event) => setBasic(event.target.checked)} /> Básica obligatoria para futuras versiones</label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="new-case-actions"><button type="button" onClick={onCancel}>Cancelar</button><button type="submit" className="primary">Crear y añadir</button></div>
  </form>
}

function CaseCode({ id, cases, renameCase }: { id: string; cases: TestCase[]; renameCase: (id: string, nextId: string) => void }) {
  const [draft, setDraft] = useState(id)
  const [error, setError] = useState('')
  const save = () => {
    const nextId = draft.trim()
    if (!nextId || cases.some((item) => item.id === nextId && item.id !== id)) {
      setError('El código debe ser único y no puede estar vacío.')
      return
    }
    setError('')
    setDraft(nextId)
    if (nextId !== id) renameCase(id, nextId)
  }

  return <div className="case-code-editor"><input className="case-id" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={save} aria-label={`Código de ${id}`} aria-invalid={Boolean(error)} />{error && <span role="alert">{error}</span>}</div>
}

function CaseTitle({ item, onSave }: { item: TestCase; onSave: (title: string) => string | undefined }) {
  const [draft, setDraft] = useState(item.title)
  const [error, setError] = useState('')
  const save = () => {
    const title = draft.trim()
    const message = title ? onSave(title) : 'Introduce el nombre de la prueba.'
    setError(message || '')
    if (!message) setDraft(title)
  }
  return <><input className="case-title" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={save} aria-label="Nombre de la prueba" aria-invalid={Boolean(error)} />{error && <span className="form-error" role="alert">{error}</span>}</>
}

function CasesView({ cases, setCases, renameCase, renameGroup, query }: { cases: TestCase[]; setCases: (items: TestCase[]) => void; renameCase: (id: string, nextId: string) => void; renameGroup: (oldPath: string[], newPath: string[]) => void; query: string }) {
  const activeCases = cases.filter((item) => !item.deleted)
  const search = query.trim().toLocaleLowerCase('es')
  const matches = activeCases.filter((item) => `${item.id} ${item.area} ${item.title} ${item.steps} ${item.expected} ${(item.groupPath || []).join(' ')}`.toLocaleLowerCase('es').includes(search))
  const visible = activeCases.filter((item) => matches.includes(item) || (
    item.groupPath?.[item.groupPath.length - 1] === item.title &&
    matches.some((match) => startsWithPath(match.groupPath, item.groupPath!))
  ))
  const root = buildPathTree(visible, (item) => item.groupPath || [item.area || 'Sin área'])
  const trash = new Map<string, { deleted: NonNullable<TestCase['deleted']>; count: number }>()
  for (const item of cases) {
    if (!item.deleted || Date.now() - Date.parse(item.deleted.at) >= recoveryPeriod) continue
    const batch = trash.get(item.deleted.batch)
    if (batch) batch.count++
    else trash.set(item.deleted.batch, { deleted: item.deleted, count: 1 })
  }
  const [adding, setAdding] = useState<{ type: 'root' } | { type: 'group'; path: string[] } | { type: 'case'; id: string } | null>(null)
  const [expandAll, setExpandAll] = useState(false)

  const updateCase = (id: string, patch: Partial<TestCase>) => {
    setCases(cases.map((item) => item.id === id ? { ...item, ...patch } : item))
  }

  const updateTitle = (item: TestCase, title: string): string | undefined => {
    if (item.title === title) return
    const path = item.groupPath
    if (path && path[path.length - 1] === item.title) {
      const newPath = [...path.slice(0, -1), title]
      if (groupPaths(cases).some((entry) => JSON.stringify(entry) === JSON.stringify(newPath))) return 'Ya existe un grupo con ese nombre en este nivel.'
      setCases(cases.map((entry) => ({
        ...entry,
        title: entry.id === item.id ? title : entry.title,
        groupPath: startsWithPath(entry.groupPath, path) ? [...newPath, ...entry.groupPath!.slice(path.length)] : entry.groupPath,
      })))
      renameGroup(path, newPath)
    } else {
      updateCase(item.id, { title })
    }
  }

  const saveNewCase = (draft: CaseDraft): string | undefined => {
    if (!adding) return 'Selecciona dónde añadir la prueba.'
    let updated = cases
    let parentPath: string[] = []
    if (adding.type === 'group') parentPath = adding.path
    if (adding.type === 'case') {
      const parent = cases.find((item) => item.id === adding.id)
      if (!parent) return 'No se encontró la prueba principal.'
      const isGroupParent = parent.groupPath?.[parent.groupPath.length - 1] === parent.title
      parentPath = isGroupParent ? parent.groupPath! : [...(parent.groupPath || []), parent.title]
      if (!isGroupParent && groupPaths(cases).some((path) => JSON.stringify(path) === JSON.stringify(parentPath))) return 'Ya existe un grupo con ese nombre en este nivel.'
      updated = cases.map((item) => item.id === parent.id ? { ...item, groupPath: parentPath } : item)
    }
    const { items, error } = createCases(updated, draft, parentPath)
    if (error) return error
    setCases([...updated, ...items])
    setAdding(null)
  }

  const renderForm = () => <NewCaseForm onSave={saveNewCase} onCancel={() => setAdding(null)} context="en el catálogo" />

  const deleteFromCatalog = (ids: string[], label: string) => {
    const selected = activeCases.filter((item) => ids.includes(item.id))
    if (!selected.length || !window.confirm(`¿Eliminar "${label}" del catálogo? Se eliminarán ${selected.length} prueba(s), incluidas sus subpruebas. Podrás recuperarlas durante 30 días; los resultados históricos se conservarán.`)) return
    const deleted = { at: new Date().toISOString(), batch: `${Date.now()}-${selected[0].id}`, label }
    setCases(cases.map((item) => selected.some((entry) => entry.id === item.id) ? { ...item, deleted } : item))
    setAdding(null)
  }

  const restoreBatch = (batch: string) => {
    const entry = cases.find((item) => item.deleted?.batch === batch)
    if (!entry?.deleted || Date.now() - Date.parse(entry.deleted.at) >= recoveryPeriod) {
      window.alert('El plazo de recuperación de 30 días ha terminado.')
      return
    }
    setCases(cases.map((item) => {
      if (item.deleted?.batch !== batch) return item
      const { deleted: _deleted, ...restored } = item
      return restored
    }))
  }

  const renderItem = (item: TestCase, children: ReactNode[] = []): ReactNode => (
    <details className="catalog-entry catalog-item-disclosure" key={`${item.id}-${search ? 'search' : 'browse'}-${expandAll}`} open={Boolean(search) || expandAll}>
      <summary className="catalog-item-summary">
        <span className="catalog-summary-code">{item.id}</span>
        <span className="catalog-summary-title"><strong>{item.title}</strong><small>{item.area || 'Sin área'}{children.length > 0 ? ` · ${children.length} bloque(s) adicional(es)` : ''}</small></span>
        {item.basic && <span className="catalog-basic-label">Básica</span>}
      </summary>
      <div className="catalog-item-body">
        <article className="case-card">
          <CaseCode id={item.id} cases={cases} renameCase={renameCase} />
          <div className="case-main">
            <div className="case-top"><input className="area-input" value={item.area} onChange={(event) => updateCase(item.id, { area: event.target.value })} aria-label={`Área de ${item.id}`} /><label className="basic-toggle"><input type="checkbox" checked={Boolean(item.basic)} onChange={(event) => updateCase(item.id, { basic: event.target.checked })} /> Básica para futuras versiones</label></div>
            <CaseTitle item={item} onSave={(title) => updateTitle(item, title)} />
            <label>Pasos<textarea value={item.steps} onChange={(event) => updateCase(item.id, { steps: event.target.value })} /></label>
            <label>Resultado esperado<textarea value={item.expected} onChange={(event) => updateCase(item.id, { expected: event.target.value })} /></label>
            <div className="case-actions"><button type="button" className="add-subtest" onClick={() => setAdding({ type: 'case', id: item.id })}>Añadir subprueba a {item.title}</button><button type="button" className="delete-button" onClick={() => deleteFromCatalog(caseIdsForSelection(activeCases, item.id), item.title)}><Trash2 size={16} /> Eliminar {item.title}</button></div>
          </div>
        </article>
        {adding?.type === 'case' && adding.id === item.id && renderForm()}
        {children.length > 0 && <details className="catalog-disclosure" key={`${search ? 'search' : 'browse'}-${expandAll}`} open={Boolean(search) || expandAll}><summary className="subtests-summary"><strong>Subpruebas de {item.title}</strong><span className="count">{children.length}</span></summary><div className="catalog-children">{children}</div></details>}
      </div>
    </details>
  )

  const renderNode = (node: PathNode<TestCase>): ReactNode => {
    const parent = node.items.find((item) => item.title === node.name)
    const children = [...node.items.filter((item) => item !== parent).map((item) => renderItem(item)), ...node.children.map(renderNode)]
    if (parent) return renderItem(parent, children)
    const descendantCount = children.length
    return <details className="catalog-group" key={`${JSON.stringify(node.path)}-${search ? 'search' : 'browse'}-${expandAll}`} open={Boolean(search) || expandAll}>
      <summary className="subtests-summary"><strong>{node.name}</strong><span className="count">{descendantCount}</span></summary>
      <div className="group-heading"><span className="subtests-label">Subpruebas</span><div className="group-actions"><button type="button" onClick={() => setAdding({ type: 'group', path: node.path })}>Añadir subprueba</button><button type="button" className="delete-button" onClick={() => deleteFromCatalog(activeCases.filter((item) => startsWithPath(item.groupPath, node.path)).map((item) => item.id), node.name)}><Trash2 size={16} /> Eliminar grupo</button></div></div>
      {adding?.type === 'group' && JSON.stringify(adding.path) === JSON.stringify(node.path) && renderForm()}
      <div className="catalog-children">{children}</div>
    </details>
  }

  return (
    <div className="content">
      <details className="panel catalog-master-disclosure" key={search ? 'catalog-search' : 'catalog-browse'} open={Boolean(search)}>
        <summary className="catalog-master-summary">
          <span><span className="eyebrow">CATÁLOGO</span><strong>Pruebas editables</strong></span>
          <span className="catalog-master-count">{activeCases.length} pruebas</span>
        </summary>
        <div className="catalog-master-body">
          <div className="panel-head"><p className="catalog-help">Abre una prueba para verla o editarla. Las pruebas básicas se añaden a las futuras versiones.</p><div className="catalog-toolbar"><button type="button" className="secondary-action" onClick={() => setExpandAll((value) => !value)}>{expandAll ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}{expandAll ? 'Minimizar todo' : 'Expandir todo'}</button><button type="button" onClick={() => setAdding({ type: 'root' })}>Crear prueba con subpruebas</button></div></div>
          {adding?.type === 'root' && renderForm()}
          <div className="case-list">
            {root.items.map((item) => renderItem(item))}{root.children.map(renderNode)}
            {matches.length === 0 && <div className="empty-state">No hay pruebas que coincidan con la búsqueda.</div>}
          </div>
        </div>
      </details>
      <details className="panel trash-panel"><summary>Pruebas eliminadas · {trash.size} grupo(s)</summary><p>Se pueden recuperar durante 30 días. Los resultados de versiones anteriores se conservan.</p>
        {[...trash.values()].sort((a, b) => b.deleted.at.localeCompare(a.deleted.at)).map(({ deleted, count }) => <div className="trash-row" key={deleted.batch}><div><strong>{deleted.label}</strong><small>{count} prueba(s) · Recuperable hasta {new Date(Date.parse(deleted.at) + recoveryPeriod).toLocaleString('es-ES')}</small></div><button type="button" onClick={() => restoreBatch(deleted.batch)}>Recuperar</button></div>)}
        {trash.size === 0 && <p>No hay pruebas disponibles para recuperar.</p>}
      </details>
    </div>
  )
}

function IncidentsView({ executions, versions, cases, setExecutions }: {
  executions: Execution[]
  versions: CubeVersion[]
  cases: TestCase[]
  setExecutions: (items: Execution[]) => void
}) {
  const incidents = executions.filter((item) => item.status === 'Fallido' || item.status === 'Bloqueado')
  const improvements = executions.filter((item) => item.improvement)
  const openCount = incidents.filter((item) => (item.incidentState || 'Abierta') !== 'Resuelta').length

  const toggleImprovement = (id: number) => {
    setExecutions(executions.map((item) => item.id === id ? { ...item, improvement: !item.improvement } : item))
  }

  return (
    <div className="content">
      <section className="panel">
        <div className="panel-head"><div><span className="eyebrow">SEGUIMIENTO</span><h3>Incidencias y mejoras</h3></div><span className="count">{openCount} abiertas · {incidents.length} total</span></div>
        <div className="incident-list">
          {incidents.map((item) => {
            const testCase = cases.find((test) => test.id === item.caseId)
            const version = versions.find((entry) => entry.id === item.versionId)
            return (
              <article className="incident-card" key={item.id}>
                {item.status === 'Bloqueado' ? <TriangleAlert size={18} /> : <TriangleAlert size={18} />}
                <div className="incident-details"><strong>{item.caseId} · {testCase?.title}</strong><span>{version?.number} · {item.date}</span><p>{item.failure || 'Sin descripción del fallo.'}</p>{item.comments && <p className="incident-comment">{item.comments}</p>}<div className="incident-fields"><label>Prioridad<select value={item.incidentPriority || 'Media'} onChange={(event) => setExecutions(executions.map((execution) => execution.id === item.id ? { ...execution, incidentPriority: event.target.value as Execution['incidentPriority'] } : execution))}><option>Baja</option><option>Media</option><option>Alta</option><option>Crítica</option></select></label><label>Responsable<input value={item.incidentOwner || ''} onChange={(event) => setExecutions(executions.map((execution) => execution.id === item.id ? { ...execution, incidentOwner: event.target.value } : execution))} placeholder="Sin asignar" /></label><label>Estado<select value={item.incidentState || 'Abierta'} onChange={(event) => setExecutions(executions.map((execution) => execution.id === item.id ? { ...execution, incidentState: event.target.value as Execution['incidentState'] } : execution))}><option>Abierta</option><option>En revisión</option><option>Resuelta</option></select></label></div></div>
                <div className="incident-actions"><StatusBadge status={item.status} /><span className={`incident-state state-${(item.incidentState || 'Abierta').toLowerCase().replace(' ', '-')}`}>{item.incidentState || 'Abierta'}</span><button className={item.improvement ? 'idea-active' : ''} onClick={() => toggleImprovement(item.id)}><Lightbulb size={15} /> Mejora</button></div>
              </article>
            )
          })}
          {incidents.length === 0 && <div className="empty-state">No hay incidencias abiertas.</div>}
        </div>
      </section>
      {improvements.length > 0 && <section className="panel ideas-panel"><div className="panel-head"><div><span className="eyebrow">OPCIONAL</span><h3>Comentarios e ideas</h3></div></div><div className="idea-list">{improvements.map((item) => <article key={item.id}><Lightbulb size={16} /><div><strong>{item.caseId}</strong><span>{item.comments || 'Idea registrada durante la prueba.'}</span></div></article>)}</div></section>}
    </div>
  )
}

export default App

