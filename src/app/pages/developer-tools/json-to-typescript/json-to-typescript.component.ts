import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createJsonBackground } from '../json-tools/json-background';
import { checkInputSize, MAX_INPUT_BYTES } from '../json-formatter/json-workspace';
import { jsonToTypeScript } from './json-to-typescript';

@Component({
  selector: 'app-json-to-typescript',
  imports: [RouterLink],
  templateUrl: './json-to-typescript.component.html',
  styleUrl: './json-to-typescript.component.css',
})
export class JsonToTypescriptComponent {
  readonly theme = createJsonBackground('converterallai.json-to-typescript.background');
  readonly source = signal('');
  readonly output = signal('');
  readonly rootName = signal('Root');
  readonly status = signal('');
  readonly error = signal(false);
  private revision = 0;

  edit(value: string): void {
    this.revision++;
    this.output.set('');
    this.status.set('');
    this.error.set(false);
    this.source.set(value);
  }

  paste(event: ClipboardEvent, editor: HTMLTextAreaElement): void {
    if (editor.selectionStart !== 0 || editor.selectionEnd !== editor.value.length) return;
    const source = event.clipboardData?.getData('text/plain');
    if (!source) return;
    event.preventDefault();
    try {
      checkInputSize(source);
      this.edit(source.replace(/\r\n?/g, '\n'));
      editor.value = this.source();
      editor.setSelectionRange(0, 0);
      editor.scrollTop = 0;
      editor.scrollLeft = 0;
    } catch (error) { this.fail(error); }
  }

  sample(): void {
    this.edit('{"users":[{"id":1,"name":"Mira"},{"id":2,"name":"Kabir","active":true}]}');
  }

  async openFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const revision = ++this.revision;
    try {
      if (file.size > MAX_INPUT_BYTES) throw new Error('Input exceeds the 2 MiB limit.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (revision === this.revision) this.edit(text);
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
      const name = this.rootName().trim() || 'Root';
      if (!/^[A-Z][A-Za-z0-9_]{0,59}$/.test(name)) {
        throw new Error('Start the type name with a capital letter and use up to 60 letters, numbers, or underscores.');
      }
      const result = jsonToTypeScript(source).replace(/^export (interface|type) Root\b/, 'export $1 ' + name);
      this.output.set(result);
      this.status.set('Output ready.');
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
    link.download = 'types.ts';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  get hasDownload() { return Boolean(this.output()); }

  private fail(error: unknown): void {
    this.error.set(true);
    this.status.set(error instanceof Error ? error.message : 'Could not process the input.');
  }
}
