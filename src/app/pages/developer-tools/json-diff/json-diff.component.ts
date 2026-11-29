import { Component } from '@angular/core';
import { JsonWorkbenchComponent } from '../json-tools/json-workbench.component';

@Component({
  selector: 'app-json-diff',
  imports: [JsonWorkbenchComponent],
  templateUrl: './json-diff.component.html',
  styleUrl: './json-diff.component.css',
})
export class JsonDiffComponent {}
