import { Component } from '@angular/core';
import { JsonWorkbenchComponent } from '../json-tools/json-workbench.component';

@Component({
  selector: 'app-json-to-csv',
  imports: [JsonWorkbenchComponent],
  templateUrl: './json-to-csv.component.html',
  styleUrl: './json-to-csv.component.css',
})
export class JsonToCsvComponent {}
