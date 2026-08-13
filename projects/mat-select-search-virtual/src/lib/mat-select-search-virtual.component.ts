import { CommonModule } from '@angular/common';
import { ScrollingModule, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Optional,
  Output,
  Self,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  ControlValueAccessor,
  FormControl,
  FormGroupDirective,
  FormsModule,
  NgControl,
  NgForm,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { ErrorStateMatcher, MatOptionModule } from '@angular/material/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { NgxMatSelectSearchModule } from 'ngx-mat-select-search';
import { BehaviorSubject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

type OnChangeFn<T> = (value: T | T[] | null) => void;
type OnTouchedFn = () => void;
type SelectValue<V> = V | V[] | null;

/**
 * Drives the inner `mat-select` error styling from the OUTER form control so
 * validators on the bound control are reflected automatically.
 */
class OuterControlErrorStateMatcher implements ErrorStateMatcher {
  constructor(private readonly getOuterControl: () => AbstractControl | null) {}

  isErrorState(
    control: FormControl | null,
    form: FormGroupDirective | NgForm | null,
  ): boolean {
    const target = this.getOuterControl() ?? control;
    const submitted = !!form && form.submitted;
    return !!(
      target &&
      target.invalid &&
      (target.touched || target.dirty || submitted)
    );
  }
}

/**
 * Material select with built-in search, CDK virtual scroll, and multi-select.
 *
 * Usage:
 *  1. Reactive forms .............. `<mat-select-search-virtual formControlName="x">`
 *  2. Template-driven forms ....... `<mat-select-search-virtual [(ngModel)]="x">`
 *  3. Standalone two-way binding .. `<mat-select-search-virtual [(value)]="x">`
 */
@Component({
  selector: 'mat-select-search-virtual',
  standalone: true,
  templateUrl: './mat-select-search-virtual.component.html',
  styleUrls: ['./mat-select-search-virtual.component.scss'],
  // Overlay panel lives outside the host; None so `.mssv-panel` styles apply.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mat-select-search-virtual',
    '[attr.tabindex]': 'disabled ? null : -1',
  },
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    ScrollingModule,
    MatFormFieldModule,
    MatSelectModule,
    MatOptionModule,
    MatProgressSpinnerModule,
    NgxMatSelectSearchModule,
  ],
})
export class MatSelectSearchVirtualComponent<T = any, V = any>
  implements ControlValueAccessor, OnInit, AfterViewInit, OnChanges, OnDestroy
{
  /** Full, unfiltered data set. Null / undefined are treated as an empty list. */
  @Input() items: T[] | null | undefined = [];

  /** Property of each item used to render the visible label. */
  @Input() displayKey = 'label';

  /** Property of each item used as the selected value. */
  @Input() valueKey = 'value';

  /** Placeholder shown in the trigger when nothing is selected. */
  @Input() placeholder = 'Select';

  /** Placeholder shown inside the search input. */
  @Input() searchPlaceholder = 'Search...';

  /** Disables the control (also toggled by the forms API). */
  @Input()
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(value: boolean) {
    this._disabled = value;
    if (value) {
      this.selectCtrl.disable({ emitEvent: false });
    } else {
      this.selectCtrl.enable({ emitEvent: false });
    }
  }
  private _disabled = false;

  /** Marks the field as required (drives the `*` and validation styling). */
  @Input()
  get required(): boolean {
    return this._required;
  }
  set required(value: boolean) {
    this._required = value;
    this.selectCtrl.setValidators(value ? [Validators.required] : []);
    this.selectCtrl.updateValueAndValidity({ emitEvent: false });
  }
  private _required = false;

  /** When true, shows a spinner and an appropriate loading message. */
  @Input() loading = false;

  /**
   * Enables multi-select. When true, the control value is `V[]` (empty array
   * when nothing is selected). Defaults to single-select (`V | null`).
   */
  @Input() multiple = false;

  /**
   * Multi-select only. When every item is selected, emit `[allSelectedValue]`
   * instead of the full value list. Leave `null` to emit every selected value.
   */
  @Input() allSelectedValue: V | null = null;

  /** Trigger text shown when every item is selected in multi-select. */
  @Input() allSelectedLabel = 'All';

  /**
   * When false, hides the search input. Multi-select still shows Select All.
   * Defaults to `true`.
   */
  @Input() showSearch = true;

  /** Debounce (ms) applied to the search input before filtering runs. */
  @Input() searchDebounce = 300;

  /** Text label for the appearance/floating label. Optional. */
  @Input() label?: string;

  /**
   * Fixed row height (px) used by the virtual scroll viewport.
   * Material 16 (MDC) options are 48px tall.
   */
  @Input() itemSize = 48;

  /** Maximum panel height (px). */
  @Input() maxPanelHeight = 256;

  /**
   * Two-way bindable value: enables `[(value)]` usage.
   * Public type stays `V | null` for single-select callers; multi-select
   * should prefer `formControlName` / `ngModel`.
   */
  @Input()
  get value(): V | null {
    return this.toExternalValue(this._value) as V | null;
  }
  set value(val: V | null) {
    const uiValue = this.toUiValue(val as SelectValue<V>);
    if (!this.valuesEqual(uiValue, this._value)) {
      this._value = uiValue;
      this.selectCtrl.setValue(this._value, { emitEvent: false });
      this.updateSelectedItem();
    }
  }
  private _value: SelectValue<V> = null;

  /** Emits whenever the selected value changes (drives `[(value)]`). */
  @Output() valueChange = new EventEmitter<V | null>();

  /**
   * Emits the full selected item object(s) from `items` whose `valueKey`
   * matches the selection.
   */
  @Output() itemSelected = new EventEmitter<T | null>();

  @ViewChild(CdkVirtualScrollViewport)
  private viewport?: CdkVirtualScrollViewport;

  @ViewChild(MatSelect)
  private matSelect?: MatSelect;

  readonly selectCtrl = new FormControl<SelectValue<V>>(null);
  readonly searchCtrl = new FormControl<string>('', { nonNullable: true });
  readonly filteredItems$ = new BehaviorSubject<T[]>([]);

  private readonly itemByValue = new Map<V, T>();
  private _selectedItem: T | null = null;
  private _selectedItems: T[] = [];

  private onChange: OnChangeFn<V> = () => undefined;
  private onTouched: OnTouchedFn = () => undefined;

  readonly errorStateMatcher: ErrorStateMatcher =
    new OuterControlErrorStateMatcher(() => this.ngControl?.control ?? null);

  constructor(
    private readonly destroyRef: DestroyRef,
    private readonly cdr: ChangeDetectorRef,
    @Optional() @Self() readonly ngControl: NgControl | null,
  ) {
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
  }

  get activeControl(): AbstractControl | null {
    return this.ngControl?.control ?? this.selectCtrl;
  }

  get showRequired(): boolean {
    if (this._required) {
      return true;
    }
    const outer = this.ngControl?.control;
    return !!outer && outer.hasValidator(Validators.required);
  }

  ngOnInit(): void {
    if (this.multiple && !Array.isArray(this._value)) {
      this._value = this._value != null ? [this._value as V] : [];
      this.selectCtrl.setValue(this._value, { emitEvent: false });
    }

    this.searchCtrl.valueChanges
      .pipe(
        debounceTime(this.searchDebounce),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.applyFilter());

    this.selectCtrl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((val) => {
        this._value = this.normalizeValue(val);
        this.updateSelectedItem();
        const external = this.toExternalValue(this._value);
        this.onChange(external);
        this.valueChange.emit(external as V | null);
        if (this.itemSelected.observed) {
          this.itemSelected.emit(
            (this.multiple ? this.selectedItems : this.selectedItem) as T | null,
          );
        }
        this.cdr.markForCheck();
      });

    this.rebuildIndex();
    this.applyFilter();
  }

  ngAfterViewInit(): void {
    const outer = this.ngControl?.control;
    if (outer) {
      outer.statusChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.cdr.markForCheck());
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['items']) {
      this.rebuildIndex();
      this.reapplyAllSelectedExpansion();
      this.applyFilter();
    }
  }

  ngOnDestroy(): void {
    this.filteredItems$.complete();
  }

  writeValue(value: SelectValue<V>): void {
    this._value = this.toUiValue(value);
    this.selectCtrl.setValue(this._value, { emitEvent: false });
    this.updateSelectedItem();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: OnChangeFn<V>): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: OnTouchedFn): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  @HostListener('focus')
  focus(): void {
    if (!this._disabled) {
      this.matSelect?.focus();
    }
  }

  onOpenedChange(opened: boolean): void {
    if (opened) {
      setTimeout(() => {
        this.viewport?.checkViewportSize();
        this.scrollToSelected();
      });
    } else {
      this.onTouched();
      if (this.searchCtrl.value) {
        this.searchCtrl.setValue('', { emitEvent: true });
      }
    }
  }

  private get panelEl(): HTMLElement | null {
    return (
      this.viewport?.elementRef.nativeElement.closest(
        '.mat-mdc-select-panel',
      ) ?? null
    );
  }

  trackByValue = (_: number, item: T): unknown => {
    return this.readKey(item, this.valueKey);
  };

  displayOf(item: T): unknown {
    return this.readKey(item, this.displayKey);
  }

  valueOf(item: T): V {
    return this.readKey(item, this.valueKey) as V;
  }

  get selectedItem(): T | null {
    return this._selectedItem;
  }

  get selectedItems(): T[] {
    return this._selectedItems;
  }

  get selectedLabel(): unknown {
    if (this.multiple) {
      if (this._selectedItems.length === 0) {
        return null;
      }
      if (this.isAllSelected) {
        return this.allSelectedLabel;
      }
      return this._selectedItems
        .map((item) => this.readKey(item, this.displayKey))
        .join(', ');
    }
    return this._selectedItem
      ? this.readKey(this._selectedItem, this.displayKey)
      : null;
  }

  get isAllSelected(): boolean {
    if (!this.multiple) {
      return false;
    }
    const items = this.items ?? [];
    if (items.length === 0) {
      return false;
    }
    const selected = new Set(Array.isArray(this._value) ? this._value : []);
    return items.every((item) =>
      selected.has(this.readKey(item, this.valueKey) as V),
    );
  }

  get viewportHeight(): number {
    const count = this.filteredItems$.value.length;
    // Reserve space for the sticky search / select-all row so the panel
    // does not grow past maxPanelHeight and spawn a second scrollbar.
    const headerOffset =
      this.showSearch || this.multiple ? this.itemSize : 0;
    const maxViewport = Math.max(
      this.itemSize,
      this.maxPanelHeight - headerOffset,
    );
    return Math.min(count * this.itemSize, maxViewport);
  }

  get toggleAllChecked(): boolean {
    if (!this.multiple) {
      return false;
    }
    const filtered = this.filteredItems$.value;
    if (filtered.length === 0) {
      return false;
    }
    const selected = new Set(Array.isArray(this._value) ? this._value : []);
    return filtered.every((item) =>
      selected.has(this.readKey(item, this.valueKey) as V),
    );
  }

  get toggleAllIndeterminate(): boolean {
    if (!this.multiple || this.toggleAllChecked) {
      return false;
    }
    const filtered = this.filteredItems$.value;
    if (filtered.length === 0) {
      return false;
    }
    const selected = new Set(Array.isArray(this._value) ? this._value : []);
    return filtered.some((item) =>
      selected.has(this.readKey(item, this.valueKey) as V),
    );
  }

  onToggleAll(selectAll: boolean): void {
    if (!this.multiple) {
      return;
    }

    const filteredValues = this.filteredItems$.value.map(
      (item) => this.readKey(item, this.valueKey) as V,
    );
    if (filteredValues.length === 0) {
      return;
    }

    const current = Array.isArray(this._value) ? this._value : [];
    let next: V[];

    if (selectAll) {
      const merged = new Set(current);
      for (const v of filteredValues) {
        merged.add(v);
      }
      next = Array.from(merged);
    } else {
      const filteredSet = new Set(filteredValues);
      next = current.filter((v) => !filteredSet.has(v));
    }

    this.selectCtrl.setValue(next);
  }

  private applyFilter(): void {
    const source = this.items ?? [];
    const term = (this.searchCtrl.value ?? '').trim().toLowerCase();

    const result = !term
      ? source.slice()
      : source.filter((item) => {
          const label = this.readKey(item, this.displayKey);
          return String(label ?? '')
            .toLowerCase()
            .includes(term);
        });

    this.filteredItems$.next(result);
    this.cdr.markForCheck();
  }

  private rebuildIndex(): void {
    this.itemByValue.clear();
    for (const item of this.items ?? []) {
      this.itemByValue.set(this.readKey(item, this.valueKey) as V, item);
    }
    this.updateSelectedItem();
  }

  private updateSelectedItem(): void {
    if (this.multiple) {
      const values = Array.isArray(this._value) ? this._value : [];
      this._selectedItems = values
        .map((v) => this.itemByValue.get(v))
        .filter((item): item is T => item != null);
      this._selectedItem = this._selectedItems[0] ?? null;
      return;
    }

    const single = this._value as V | null;
    this._selectedItem =
      single == null ? null : this.itemByValue.get(single) ?? null;
    this._selectedItems = this._selectedItem ? [this._selectedItem] : [];
  }

  private normalizeValue(val: SelectValue<V>): SelectValue<V> {
    if (this.multiple) {
      if (Array.isArray(val)) {
        return val;
      }
      return val != null ? [val] : [];
    }
    if (Array.isArray(val)) {
      return (val[0] ?? null) as V | null;
    }
    return val ?? null;
  }

  private toUiValue(val: SelectValue<V>): SelectValue<V> {
    if (this.multiple && this.isAllSelectedSentinel(val)) {
      return this.allItemValues();
    }
    return this.normalizeValue(val);
  }

  private toExternalValue(val: SelectValue<V>): SelectValue<V> {
    if (
      this.multiple &&
      this.allSelectedValue != null &&
      this.isEveryItemSelected(val)
    ) {
      return [this.allSelectedValue];
    }
    return val;
  }

  private isAllSelectedSentinel(val: SelectValue<V>): boolean {
    if (!this.multiple || this.allSelectedValue == null) {
      return false;
    }
    if (Array.isArray(val)) {
      return val.length === 1 && this.sentinelEquals(val[0], this.allSelectedValue);
    }
    return this.sentinelEquals(val, this.allSelectedValue);
  }

  private sentinelEquals(a: unknown, b: unknown): boolean {
    if (a === b) {
      return true;
    }
    if (
      (typeof a === 'number' || typeof a === 'string') &&
      (typeof b === 'number' || typeof b === 'string')
    ) {
      return String(a) === String(b);
    }
    return false;
  }

  private isEveryItemSelected(val: SelectValue<V>): boolean {
    const items = this.items ?? [];
    if (!this.multiple || items.length === 0) {
      return false;
    }
    const selected = new Set(Array.isArray(val) ? val : []);
    return items.every((item) =>
      selected.has(this.readKey(item, this.valueKey) as V),
    );
  }

  private allItemValues(): V[] {
    return (this.items ?? []).map(
      (item) => this.readKey(item, this.valueKey) as V,
    );
  }

  private reapplyAllSelectedExpansion(): void {
    if (!this.multiple || this.allSelectedValue == null) {
      return;
    }

    const outer = this.ngControl?.control?.value as SelectValue<V> | undefined;
    const candidate =
      outer !== undefined ? outer : this.toExternalValue(this._value);

    if (!this.isAllSelectedSentinel(candidate)) {
      return;
    }

    const all = this.allItemValues();
    if (!this.valuesEqual(all, this._value)) {
      this._value = all;
      this.selectCtrl.setValue(all, { emitEvent: false });
      this.updateSelectedItem();
    }
  }

  private valuesEqual(a: SelectValue<V>, b: SelectValue<V>): boolean {
    if (a === b) {
      return true;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) {
        return false;
      }
      return a.every((v, i) => v === b[i]);
    }
    return false;
  }

  private scrollToSelected(): void {
    const vp = this.viewport;
    if (!vp) {
      return;
    }

    let index = -1;
    if (this.multiple) {
      const selected = new Set(Array.isArray(this._value) ? this._value : []);
      if (selected.size === 0) {
        return;
      }
      index = this.filteredItems$.value.findIndex((item) =>
        selected.has(this.readKey(item, this.valueKey) as V),
      );
    } else if (this._value != null) {
      index = this.filteredItems$.value.findIndex(
        (item) => this.readKey(item, this.valueKey) === this._value,
      );
    }

    if (index < 0) {
      return;
    }
    const apply = () => {
      const panel = this.panelEl;
      if (panel) {
        panel.scrollTop = 0;
      }
      vp.scrollToIndex(index);
    };
    apply();
    requestAnimationFrame(apply);
  }

  private readKey(item: T, key: string): unknown {
    if (item == null) {
      return null;
    }
    if (typeof item !== 'object') {
      return item;
    }
    return (item as Record<string, unknown>)[key];
  }
}
