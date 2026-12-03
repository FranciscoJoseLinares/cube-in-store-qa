export interface SheetsAdapter {
  listVersions(): Promise<unknown[]>
  listCases(): Promise<unknown[]>
  listExecutions(): Promise<unknown[]>
  saveExecution(execution: unknown): Promise<void>
  saveIncident(incident: unknown): Promise<void>
}

export class LocalDemoAdapter implements SheetsAdapter {
  async listVersions() { return [] }
  async listCases() { return [] }
  async listExecutions() { return [] }
  async saveExecution() {}
  async saveIncident() {}
}

// Replace LocalDemoAdapter with an Apps Script-backed implementation only after
// the approved endpoint and spreadsheet permissions are available.
export const qaDataAdapter: SheetsAdapter = new LocalDemoAdapter()
