import { Component } from '@angular/core';
import { JsonWorkbenchComponent } from '../json-tools/json-workbench.component';

@Component({
  selector: 'app-json-to-typescript',
  imports: [JsonWorkbenchComponent],
  templateUrl: './json-to-typescript.component.html',
  styleUrl: './json-to-typescript.component.css',
})
export class JsonToTypescriptComponent {}
