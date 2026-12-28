/** For tests: what goes to the folder is sent by XMLHttpRequest, for its progress. This one hands it to the test's own `fetch`. */
export class SentByFetch {
  status = 0; responseText = ''; responseURL = ''; upload = {}; onload = (): void => undefined; onerror = (): void => undefined;
  private path = '';
  open(_: string, path: string): void { this.path = path; }
  setRequestHeader(): void { /* not looked at */ }
  abort(): void { /* the folder may have taken it all the same */ }
  send(body: string): void {
    void fetch(this.path, { method: 'POST', body }).then(async (r) => { this.status = r.status; this.responseText = JSON.stringify(await r.json()); this.onload(); }, () => this.onerror());
  }
}
