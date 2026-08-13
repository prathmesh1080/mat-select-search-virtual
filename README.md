# mat-select-search-virtual

Angular Material `mat-select` with built-in **search/filter**, **CDK virtual scroll**, and **multi-select** (including Select All). Renders real Material form-field / select / option controls so it blends with your app's existing Material theme.

**License:** MIT  
**Repo:** https://github.com/prathmesh1080/mat-select-search-virtual

## Compatibility

| Package | Version |
|---------|---------|
| Angular / Material / CDK | ^16 \|\| ^17 \|\| ^18 \|\| ^19 \|\| ^20 \|\| ^21 |
| ngx-mat-select-search | ^8.0.6 (installed automatically) |

```bash
npm i mat-select-search-virtual
```

One package line supports Angular **16 through 21**. Match your app's Angular / Material major; no separate install per Angular version.

## Install

Your app should already have Angular 16–21 + matching Angular Material. Then:

```bash
npm i mat-select-search-virtual
```

No `--force` or `--legacy-peer-deps` required. `ngx-mat-select-search` is pulled in as a dependency of this package.

Peer dependencies (provided by your app):

- `@angular/animations`, `@angular/common`, `@angular/core`, `@angular/forms` ^16–^21
- `@angular/cdk`, `@angular/material` ^16–^21
- `rxjs` ^7

Ensure Angular Material theming is set up in your app (prebuilt theme or custom theme). This library does **not** ship a theme.

## Usage

Standalone component — import it directly:

```ts
import { MatSelectSearchVirtualComponent } from 'mat-select-search-virtual';

@Component({
  standalone: true,
  imports: [MatSelectSearchVirtualComponent, ReactiveFormsModule],
  // ...
})
export class MyComponent {}
```

```html
<mat-select-search-virtual
  formControlName="branchId"
  [items]="branches"
  displayKey="name"
  valueKey="id"
  label="Branch"
  placeholder="Select branch"
></mat-select-search-virtual>
```

### Multi-select

```html
<mat-select-search-virtual
  formControlName="roleIds"
  [items]="roles"
  displayKey="name"
  valueKey="id"
  label="Roles"
  [multiple]="true"
  [allSelectedValue]="0"
  allSelectedLabel="All"
></mat-select-search-virtual>
```

### Bindings

Also supports `[(ngModel)]` and `[(value)]`.

## Main inputs / outputs

| API | Description |
|-----|-------------|
| `items` | Option list |
| `displayKey` / `valueKey` | Label and value property names (default `label` / `value`) |
| `multiple` | Multi-select mode |
| `showSearch` | Show/hide search (default `true`) |
| `loading` | Loading state inside the panel |
| `allSelectedValue` / `allSelectedLabel` | Optional “select all” sentinel + trigger label |
| `searchDebounce` | Filter debounce ms (default `300`) |
| `itemSize` / `maxPanelHeight` | Virtual scroll row height / panel max height |
| `valueChange` / `itemSelected` | Selection events |

## Local development

```bash
npm install
npm start          # demo app
npm run build      # library → dist/mat-select-search-virtual
```

## Publish (maintainers)

### GitHub Actions (recommended)

1. Create an npm **Automation** token: https://www.npmjs.com/settings/~/tokens  
2. In the GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `NPM_TOKEN`
   - Value: the token from step 1  
3. Bump `version` in `projects/mat-select-search-virtual/package.json`  
4. Commit & push, then create a **GitHub Release** (e.g. tag `v16.1.0`)  
5. The [publish workflow](.github/workflows/publish.yml) builds and runs `npm publish` from `dist/`

### Manual

```bash
npm run build
cd dist/mat-select-search-virtual
npm publish --access public
```

When a new Angular major is verified, widen the peer ranges and publish a patch/minor (e.g. `16.2.0`).

## License

MIT © prathmesh1080
