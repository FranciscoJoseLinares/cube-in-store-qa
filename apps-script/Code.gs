const SPREADSHEET_ID = '1Qg-5yhGcQo9aquzES0EhXV20yRBpW6w_a8DuKSZRM1E'

const SHEETS = {
  versions: ['id', 'number', 'release_date', 'description', 'status', 'selected_groups_json', 'created_at', 'updated_at'],
  test_cases: ['id', 'area', 'title', 'steps', 'expected_result', 'is_basic', 'group_path_json', 'catalog_import', 'deleted_at', 'deleted_batch', 'deleted_label'],
  executions: ['id', 'version_id', 'case_id', 'status', 'tester_alias', 'execution_date', 'failure', 'comments', 'is_improvement', 'created_at', 'updated_at'],
  incidents: ['id', 'execution_id', 'type', 'status', 'priority', 'owner', 'description', 'comments', 'created_at', 'resolved_at'],
}

function doPost(event) {
  try {
    const request = JSON.parse(event.postData.contents || '{}')
    if (request.spreadsheetId !== SPREADSHEET_ID) throw new Error('Hoja no autorizada.')
    if (request.action !== 'sync') throw new Error('Acción no admitida.')
    synchronize(request.data || {})
    return jsonResponse({ ok: true, data: { synchronizedAt: new Date().toISOString() } })
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || 'No se pudo sincronizar.' })
  }
}

function synchronize(data) {
  const versions = Array.isArray(data.versions) ? data.versions : []
  const cases = Array.isArray(data.cases) ? data.cases : []
  const executions = Array.isArray(data.executions) ? data.executions : []
  const incidents = []
  const now = new Date().toISOString()

  executions.forEach((execution) => {
    if (!['Fallido', 'Bloqueado'].includes(execution.status)) return
    incidents.push({
      id: `inc-${execution.id}`,
      execution_id: execution.id,
      type: 'Incidencia',
      status: execution.incidentState || 'Abierta',
      priority: execution.incidentPriority || 'Media',
      owner: execution.incidentOwner || '',
      description: execution.failure || '',
      comments: execution.comments || '',
      created_at: execution.date || now,
      resolved_at: execution.incidentState === 'Resuelta' ? now : '',
    })
  })

  replaceSheet('versions', versions.map((item) => ({
    id: item.id,
    number: item.number,
    release_date: item.date,
    description: item.description,
    status: item.status,
    selected_groups_json: JSON.stringify(item.selectedGroups || []),
    created_at: item.date || now,
    updated_at: now,
  })))
  replaceSheet('test_cases', cases.map((item) => ({
    id: item.id,
    area: item.area,
    title: item.title,
    steps: item.steps,
    expected_result: item.expected,
    is_basic: Boolean(item.basic),
    group_path_json: JSON.stringify(item.groupPath || []),
    catalog_import: item.catalogImport || '',
    deleted_at: item.deleted?.at || '',
    deleted_batch: item.deleted?.batch || '',
    deleted_label: item.deleted?.label || '',
  })))
  replaceSheet('executions', executions.map((item) => ({
    id: item.id,
    version_id: item.versionId,
    case_id: item.caseId,
    status: item.status,
    tester_alias: item.tester || '',
    execution_date: item.date,
    failure: item.failure || '',
    comments: item.comments || '',
    is_improvement: Boolean(item.improvement),
    created_at: item.date || now,
    updated_at: now,
  })))
  replaceSheet('incidents', incidents)
}

function replaceSheet(name, rows) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(name)
  if (!sheet) throw new Error(`Falta la pestaña ${name}.`)
  const headers = SHEETS[name]
  const values = rows.map((row) => headers.map((header) => row[header] ?? ''))
  sheet.clearContents()
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold')
  if (values.length) sheet.getRange(2, 1, values.length, headers.length).setValues(values)
  sheet.setFrozenRows(1)
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON)
}
