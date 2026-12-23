export interface SheetsAdapter {
  readonly spreadsheet: {
    id: string
    title: string
    url: string
    tables: {
      versions: string
      testCases: string
      executions: string
      incidents: string
    }
  }
  listVersions(): Promise<unknown[]>
  listCases(): Promise<unknown[]>
  listExecutions(): Promise<unknown[]>
  saveExecution(execution: unknown): Promise<void>
  saveIncident(incident: unknown): Promise<void>
  sync(payload: unknown): Promise<unknown>
}

export const cubeQaSpreadsheet = {
  id: '1Qg-5yhGcQo9aquzES0EhXV20yRBpW6w_a8DuKSZRM1E',
  title: 'Cube in Store QA - Database',
  url: 'https://docs.google.com/spreadsheets/d/1Qg-5yhGcQo9aquzES0EhXV20yRBpW6w_a8DuKSZRM1E/edit',
  tables: {
    versions: 'versions',
    testCases: 'test_cases',
    executions: 'executions',
    incidents: 'incidents',
  },
} as const

export class LocalDemoAdapter implements SheetsAdapter {
  readonly spreadsheet = cubeQaSpreadsheet
  async listVersions() { return [] }
  async listCases() { return [] }
  async listExecutions() { return [] }
  async saveExecution() {}
  async saveIncident() {}
  async sync() { throw new Error('Configura el endpoint autorizado antes de sincronizar.') }
}

export class AppsScriptSheetsAdapter implements SheetsAdapter {
  readonly spreadsheet = cubeQaSpreadsheet

  constructor(private readonly endpoint: string) {}

  async listVersions() { return this.request('listVersions') }
  async listCases() { return this.request('listCases') }
  async listExecutions() { return this.request('listExecutions') }
  async saveExecution(execution: unknown) { await this.request('saveExecution', execution) }
  async saveIncident(incident: unknown) { await this.request('saveIncident', incident) }
  async sync(payload: unknown) { return this.request('sync', payload) }

  private async request(action: string, data?: unknown) {
    if (!this.endpoint) throw new Error('Configura el endpoint autorizado de Google Apps Script.')
    const response = await fetch(this.endpoint, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, spreadsheetId: this.spreadsheet.id, data }),
    })
    if (!response.ok) throw new Error(`Google Sheets respondió con estado ${response.status}.`)
    const result = await response.json()
    if (result?.ok === false) throw new Error(result.error || 'La sincronización no se completó.')
    return result.data
  }
}
