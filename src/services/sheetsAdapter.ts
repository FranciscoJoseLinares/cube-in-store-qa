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
}

// The spreadsheet reference is associated now. Network synchronization must
// be implemented by an approved Apps Script endpoint with no frontend secrets.
export const qaDataAdapter: SheetsAdapter = new LocalDemoAdapter()
