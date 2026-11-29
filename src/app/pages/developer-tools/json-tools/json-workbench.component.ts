import { Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { checkInputSize, MAX_INPUT_BYTES } from '../json-formatter/json-workspace';
import { diffJson, jsonToCsv, jsonToTypeScript, type JsonTool } from './json-transforms';

const config = {
  diff: { action: 'Compare JSON', file: 'changes.json', sample: '{"status":"pending","items":[1,2]}', after: '{"status":"ready","items":[1,3],"count":2}' },
  csv: { action: 'Convert to CSV', file: 'data.csv', sample: '[{"name":"Mira","active":true},{"name":"Kabir","active":false}]', after: '' },
  typescript: { action: 'Generate TypeScript', file: 'types.ts', sample: '{"users":[{"id":1,"name":"Mira"},{"id":2,"name":"Kabir","active":true}]}', after: '' },
};

@Component({
  selector: 'app-json-workbench',
  imports: [RouterLink],
  templateUrl: './json-workbench.component.html',
  styleUrl: './json-workbench.component.css',
})
export class JsonWorkbenchComponent {
  readonly mode = input.required<JsonTool>();
  readonly title = input.required<string>();
  readonly intro = input.required<string>();
  readonly source = signal('');
  readonly after = signal('');
  readonly output = signal('');
  readonly status = signal('');
  readonly error = signal(false);
  private revision = 0;

  get settings() { return config[this.mode()]; }

  edit(value: string, second = false): void {
    this.revision++;
    this.output.set('');
    this.status.set('');
    this.error.set(false);
    (second ? this.after : this.source).set(value);
  }

  paste(event: ClipboardEvent, editor: HTMLTextAreaElement, second = false): void {
    if (editor.selectionStart !== 0 || editor.selectionEnd !== editor.value.length) return;
    const source = event.clipboardData?.getData('text/plain');
    if (!source) return;
    event.preventDefault();
    try {
      checkInputSize(source);
      this.edit(source.replace(/\r\n?/g, '\n'), second);
      editor.value = second ? this.after() : this.source();
      editor.setSelectionRange(0, 0);
      editor.scrollTop = 0;
      editor.scrollLeft = 0;
    } catch (error) { this.fail(error); }
  }

  sample(): void {
    this.edit(this.settings.sample);
    this.edit(this.settings.after, true);
  }

  async openFile(input: HTMLInputElement, second = false): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const revision = ++this.revision;
    try {
      if (file.size > MAX_INPUT_BYTES) throw new Error('Input exceeds the 2 MiB limit.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (revision === this.revision) this.edit(text, second);
    } catch (error) {
      if (revision === this.revision) this.fail(error);
    }
  }

  run(): void {
    this.revision++;
    this.output.set('');
    this.error.set(false);
    try {
      const source = this.source().replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
      checkInputSize(source);
      const result = this.mode() === 'diff'
        ? diffJson(source, this.after().replace(/\r\n?/g, '\n').replace(/^\uFEFF/, ''))
        : this.mode() === 'csv' ? jsonToCsv(source) : jsonToTypeScript(source);
      this.output.set(result);
      this.status.set(result === 'No differences found.' ? result : 'Output ready.');
    } catch (error) { this.fail(error); }
  }

  async copy(editor: HTMLTextAreaElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.output());
      this.status.set('Output copied.');
    } catch {
      editor.focus();
      editor.select();
      this.status.set('Output selected. Use your device’s copy shortcut.');
    }
  }

  download(): void {
    const url = URL.createObjectURL(new Blob([this.output()], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = this.settings.file;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  get hasDownload() { return Boolean(this.output() && this.output() !== 'No differences found.'); }

  private fail(error: unknown): void {
    this.error.set(true);
    this.status.set(error instanceof Error ? error.message : 'Could not process the input.');
  }
}
