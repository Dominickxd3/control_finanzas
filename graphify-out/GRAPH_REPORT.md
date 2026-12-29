# Graph Report - gsrc  (2026-12-28)

## Corpus Check
- 108 files · ~22,545 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 779 nodes · 1901 edges · 39 communities (29 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 27 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- inicio.tsx
- cn
- Usuario
- app.module.ts
- Transaccion
- http.spec.ts
- Categoria
- index.ts
- MetaAhorro
- MetasAhorroService
- dependencies
- components.json
- web/package.json
- compilerOptions
- @nestjs/common
- events.module.ts
- shared/package.json
- dependencies
- devDependencies
- compilerOptions
- main.tsx
- pantallas.spec.ts
- compilerOptions
- api/package.json
- vite.config.ts
- ui-store.ts
- nest-cli.json
- AuthController
- lazy.tsx
- scripts
- scripts
- AbonoProps
- ref_vitest
- SidebarContextProps
- AuthState
- passport@^0.7.0
- reflect-metadata
- @types/passport-jwt@^4.0.2

## God Nodes (most connected - your core abstractions)
1. `cn()` - 74 edges
2. `Usuario` - 42 edges
3. `@nestjs/common` - 33 edges
4. `Inicio()` - 33 edges
5. `react` - 31 edges
6. `Button()` - 31 edges
7. `apiRequest()` - 26 edges
8. `TransaccionForm()` - 25 edges
9. `useAuth` - 24 edges
10. `CurrentUser` - 23 edges

## Surprising Connections (you probably didn't know these)
- `Transaccion` --references--> `Categoria`  [EXTRACTED]
  apps/api/src/transacciones/entities/transaccion.entity.ts → apps/api/src/categorias/entities/categoria.entity.ts
- `ResumenDashboard` --references--> `Transaccion`  [EXTRACTED]
  apps/api/src/dashboard/dashboard.service.ts → apps/api/src/transacciones/entities/transaccion.entity.ts
- `MetaAhorro` --references--> `Usuario`  [EXTRACTED]
  apps/api/src/metas-ahorro/entities/meta-ahorro.entity.ts → apps/api/src/usuarios/entities/usuario.entity.ts
- `Transaccion` --references--> `Usuario`  [EXTRACTED]
  apps/api/src/transacciones/entities/transaccion.entity.ts → apps/api/src/usuarios/entities/usuario.entity.ts
- `Privado()` --calls--> `AppShell()`  [EXTRACTED]
  apps/web/src/App.tsx → apps/web/src/components/layout/AppShell.tsx

## Import Cycles
- 2-file cycle: `apps/api/src/metas-ahorro/entities/meta-ahorro.entity.ts -> apps/api/src/usuarios/entities/usuario.entity.ts -> apps/api/src/metas-ahorro/entities/meta-ahorro.entity.ts`
- 2-file cycle: `apps/api/src/transacciones/entities/transaccion.entity.ts -> apps/api/src/usuarios/entities/usuario.entity.ts -> apps/api/src/transacciones/entities/transaccion.entity.ts`

## Communities (39 total, 10 thin omitted)

### Community 0 - "inicio.tsx"
Cohesion: 0.06
Nodes (86): App(), Privado(), Anillo(), handleSubmit(), RequireAuth(), FONDOS, importe(), proximaFecha() (+78 more)

### Community 1 - "cn"
Cohesion: 0.06
Nodes (79): AbonoDialog(), NuevoMetaDialog(), handleSubmit(), AppShell(), AppSidebar(), BottomNav(), isNavActive(), NAV_ITEMS (+71 more)

### Community 2 - "Usuario"
Cohesion: 0.10
Nodes (10): AuthService, AuthResponse, JwtPayload, JwtStrategy, Usuario, UsuariosModule, UsuariosService, @nestjs/config (+2 more)

### Community 3 - "app.module.ts"
Cohesion: 0.08
Nodes (14): @nestjs/platform-fastify@^12.7.6, AppModule, configurarApp(), AuthModule, IS_PUBLIC_KEY, JwtAuthGuard, DashboardModule, EventsModule (+6 more)

### Community 4 - "Transaccion"
Cohesion: 0.09
Nodes (4): ResumenDashboard, Transaccion, TransaccionesController, TransaccionesService

### Community 5 - "http.spec.ts"
Cohesion: 0.10
Nodes (7): Tarjeta, TarjetasController, TarjetasService, repo, tarjeta, tokens, @nestjs/typeorm

### Community 6 - "Categoria"
Cohesion: 0.11
Nodes (4): CategoriasController, CategoriasModule, CategoriasService, Categoria

### Community 7 - "index.ts"
Cohesion: 0.08
Nodes (23): CategoriaInput, categoriaSchema, dia, email, fecha, FiltrosTransaccion, filtrosTransaccionSchema, LoginInput (+15 more)

### Community 8 - "MetaAhorro"
Cohesion: 0.12
Nodes (6): decimalTransformer, DashboardController, DashboardService, SumaResultado, MetaAhorro, typeorm

### Community 10 - "dependencies"
Cohesion: 0.09
Nodes (23): dependencies, @cf/shared@workspace:*, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^1.96.0, motion@^15.0.3, radix-ui@^1.10.1, react@^19.3.1 (+15 more)

### Community 11 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 12 - "web/package.json"
Cohesion: 0.12
Nodes (21): devDependencies, tailwindcss@^4.3.5, @types/node@^22.20.8, @types/react@^19.3.4, @types/react-dom@^19.3.0, typescript@^5.9.3, vitest@^5.1.2, workbox-window@^7.4.1 (+13 more)

### Community 13 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, declaration, emitDecoratorMetadata, esModuleInterop, experimentalDecorators, forceConsistentCasingInFileNames, module, moduleResolution (+11 more)

### Community 14 - "@nestjs/common"
Cohesion: 0.32
Nodes (3): CurrentUser, ZodPipe, @nestjs/common

### Community 15 - "events.module.ts"
Cohesion: 0.20
Nodes (4): CambiosInterceptor, EventsController, EventsService, rxjs

### Community 16 - "shared/package.json"
Cohesion: 0.13
Nodes (17): dependencies, zod@^4.6.7, devDependencies, typescript@^5.9.3, vitest@^5.1.2, exports, typescript, vitest (+9 more)

### Community 17 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, bcryptjs@^2.4.3, @cf/shared@workspace:*, @nestjs/common@^12.7.6, @nestjs/config@^12.1.2, @nestjs/core@^12.7.6, @nestjs/jwt@^12.0.6, @nestjs/passport@^12.0.3 (+9 more)

### Community 18 - "devDependencies"
Cohesion: 0.13
Nodes (15): devDependencies, @nestjs/cli@^12.1.0, @nestjs/testing@^12.7.6, @swc/cli@^0.8.2, @swc/core@^1.16.32, @types/bcryptjs@^2.4.6, @types/node@^22.20.8, typescript@^5.9.3 (+7 more)

### Community 19 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, paths (+6 more)

### Community 20 - "main.tsx"
Cohesion: 0.19
Nodes (8): @fontsource-variable/inter@^6.0.1, react-dom@^19.3.1, @tanstack/react-query@^5.109.0, Toaster(), queryClient, @fontsource-variable/inter, react-dom, @tanstack/react-query

### Community 21 - "pantallas.spec.ts"
Cohesion: 0.17
Nodes (7): casa, comida, DATOS, hoy, sueldo, @playwright/test@^1.66.1, @playwright/test

### Community 22 - "compilerOptions"
Cohesion: 0.17
Nodes (11): compilerOptions, declaration, module, moduleResolution, outDir, rootDir, skipLibCheck, strict (+3 more)

### Community 23 - "api/package.json"
Cohesion: 0.20
Nodes (9): mssql@^11.0.3, vitest@^5.1.2, engines, node, vitest, name, private, version (+1 more)

### Community 24 - "vite.config.ts"
Cohesion: 0.20
Nodes (8): @tailwindcss/vite@^4.3.5, vite@^8.4.6, vite-plugin-pwa@^2.0.0, @vitejs/plugin-react@^6.4.0, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 25 - "ui-store.ts"
Cohesion: 0.27
Nodes (6): BotonTema(), aplicar(), Periodo, Tema, UI, useUI

### Community 26 - "nest-cli.json"
Cohesion: 0.25
Nodes (7): collection, compilerOptions, builder, deleteOutDir, typeCheck, $schema, sourceRoot

### Community 28 - "lazy.tsx"
Cohesion: 0.43
Nodes (4): echarts@^6.1.0, EChart, Grafico(), echarts

### Community 29 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, dev, e2e, preview, test, typecheck

### Community 30 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, start:prod, test, typecheck

## Knowledge Gaps
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@nestjs/common` connect `@nestjs/common` to `Usuario`, `app.module.ts`, `http.spec.ts`, `Categoria`, `MetaAhorro`, `events.module.ts`, `dependencies`, `api/package.json`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `inicio.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05798898071625344 - nodes in this community are weakly interconnected._
- **Why does `Usuario` connect `Usuario` to `Transaccion`, `http.spec.ts`, `MetaAhorro`, `MetasAhorroService`, `@nestjs/common`, `events.module.ts`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.05996573386636208 - nodes in this community are weakly interconnected._
- **Why does `react` connect `inicio.tsx` to `cn`, `dependencies`, `web/package.json`, `main.tsx`, `lazy.tsx`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Should `Usuario` be split into smaller, more focused modules?**
  _Cohesion score 0.10121457489878542 - nodes in this community are weakly interconnected._
- **Should `app.module.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08064516129032258 - nodes in this community are weakly interconnected._