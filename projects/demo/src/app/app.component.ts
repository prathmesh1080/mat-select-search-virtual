import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatSelectSearchVirtualComponent } from 'mat-select-search-virtual';

interface OptionItem {
  id: number;
  name: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatSelectSearchVirtualComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent {
  readonly branches: OptionItem[] = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    name: `Branch ${i + 1}`,
  }));

  readonly largeList: OptionItem[] = Array.from({ length: 10000 }, (_, i) => ({
    id: i + 1,
    name: `Item ${i + 1}`,
  }));

  readonly roles: OptionItem[] = [
    { id: 1, name: 'Admin' },
    { id: 2, name: 'Manager' },
    { id: 3, name: 'Officer' },
    { id: 4, name: 'Viewer' },
    { id: 5, name: 'Auditor' },
  ];

  loading = false;
  loadingItems: OptionItem[] = [];

  readonly form = this.fb.group({
    branchId: [null as number | null, Validators.required],
    roles: [[] as number[]],
    largeItemId: [null as number | null],
    loadingId: [null as number | null],
  });

  constructor(private readonly fb: FormBuilder) {}

  simulateLoading(): void {
    this.loading = true;
    this.loadingItems = [];
    this.form.patchValue({ loadingId: null });
    setTimeout(() => {
      this.loadingItems = this.branches.slice(0, 15);
      this.loading = false;
    }, 1500);
  }
}
