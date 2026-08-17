/* ============================================================================
   CONTROL FINANZAS PERSONALES - FASE 1
   ----------------------------------------------------------------------------
   Script T-SQL para Microsoft SQL Server (2019+ / Azure SQL Database)

   Contenido:
     1. Creacion de la base de datos (opcional, descomentar si se requiere)
     2. Tabla: Usuarios
     3. Tabla: Categorias
     4. Tabla: Transacciones
     5. Tabla: MetasAhorro
     6. Indices de rendimiento sobre consultas frecuentes
     7. Datos iniciales (seed) de categorias por defecto

   Conviene usar DATETIME2 (mayor precision) y DECIMAL(18,2) para el dinero.
   Ejecutar preferentemente en el contexto de la base "ControlFinanzas".
   ============================================================================ */


/* ----------------------------------------------------------------------------
   0. CREACION DE LA BASE DE DATOS (opcional)
   Descomentar si aun no existe la base de datos:
---------------------------------------------------------------------------- */
-- CREATE DATABASE ControlFinanzas;
-- GO


/* ----------------------------------------------------------------------------
   1. TABLA: Usuarios
   ----------------------------------------------------------------------------
   Almacena las cuentas de usuario. La contrasena jamas se guarda en texto
   plano: se almacena el hash generado (BCrypt / Argon2) en PasswordHash.
---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Usuarios', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Usuarios
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        Nombre        NVARCHAR(100)     NOT NULL,                 -- Nombre visible del usuario
        Email         NVARCHAR(255)     NOT NULL,                 -- Email de acceso (unico)
        PasswordHash  NVARCHAR(255)     NOT NULL,                 -- Hash de la contrasena, NUNCA el texto plano
        FechaCreacion DATETIME2(0)      NOT NULL
            CONSTRAINT DF_Usuarios_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_Usuarios PRIMARY KEY CLUSTERED (Id ASC)
    );
END;
GO

-- Unicidad del email: impide duplicados a nivel de base de datos
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Usuarios_Email' AND object_id = OBJECT_ID(N'dbo.Usuarios'))
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_Usuarios_Email ON dbo.Usuarios (Email ASC);
END;
GO


/* ----------------------------------------------------------------------------
   2. TABLA: Categorias
   ----------------------------------------------------------------------------
   Catalogo de categorias de ingresos y gastos. Es un catalogo GLOBAL
   (compartido por todos los usuarios) pues no pertenece a un usuario en
   particular: todos usan las mismas categorias base.

   Tipo: 'INGRESO' | 'GASTO'  (se valida con un CHECK constraint)
---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Categorias', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Categorias
    (
        Id     INT IDENTITY(1,1) NOT NULL,
        Nombre NVARCHAR(50)      NOT NULL,                        -- p.ej. "Comida", "Sueldo"
        Tipo   CHAR(1)           NOT NULL,                        -- 'I' = INGRESO, 'G' = GASTO
        Icono  NVARCHAR(50)      NULL,                            -- nombre o clave del icono (UI)
        Color  CHAR(7)           NULL                             -- color hexadecimal p.ej. '#F59E0B'
            CONSTRAINT DF_Categorias_Color DEFAULT ('#6B7280'),

        CONSTRAINT PK_Categorias   PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT CK_Categorias_Tipo CHECK (Tipo IN ('I', 'G'))  -- solo permite los 2 valores validos
    );
END;
GO


/* ----------------------------------------------------------------------------
   3. TABLA: Transacciones
   ----------------------------------------------------------------------------
   Movimientos de dinero (ingresos y gastos) de cada usuario.

   Relaciones:
     - Un Usuario tiene muchas Transacciones (FK -> Usuarios)
     - Una Categoria identifica muchas Transacciones (FK -> Categorias)
   NOTA: `ON DELETE NO ACTION` evita borrados en cascada accidentales.
         Si se eliminan datos, se decidira el tipo de borrado a nivel de
         aplicacion.
---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Transacciones', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Transacciones
    (
        Id          INT IDENTITY(1,1) NOT NULL,
        UsuarioId   INT               NOT NULL,
        CategoriaId INT               NOT NULL,
        Monto       DECIMAL(18,2)     NOT NULL,
        Fecha       DATETIME2(0)      NOT NULL,                   -- fecha/hora del movimiento
        Descripcion NVARCHAR(255)     NULL,                       -- detalle opcional del movimiento

        CONSTRAINT PK_Transacciones PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_Transacciones_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION
            ON UPDATE NO ACTION,
        CONSTRAINT FK_Transacciones_Categorias
            FOREIGN KEY (CategoriaId) REFERENCES dbo.Categorias (Id)
            ON DELETE NO ACTION
            ON UPDATE NO ACTION,
        CONSTRAINT CK_Transacciones_Monto CHECK (Monto > 0)       -- el signo lo define la categoria (I/G)
    );
END;
GO


/* ----------------------------------------------------------------------------
   4. TABLA: MetasAhorro
   ----------------------------------------------------------------------------
   Metas de ahorro de cada usuario, con el progreso acumulado.

     MontoObjetivo : cantidad total que se quiere reunir
     MontoActual   : saldo ya depositado en la meta
     FechaLimite   : fecha tope (opcional) para cumplir la meta
---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.MetasAhorro', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MetasAhorro
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        UsuarioId     INT               NOT NULL,
        Nombre        NVARCHAR(100)     NOT NULL,                 -- p.ej. "Vacaciones 2026"
        MontoObjetivo DECIMAL(18,2)     NOT NULL,
        MontoActual   DECIMAL(18,2)     NOT NULL
            CONSTRAINT DF_MetasAhorro_MontoActual DEFAULT (0),
        FechaLimite   DATE              NULL,                     -- NULL = sin fecha limite

        CONSTRAINT PK_MetasAhorro PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_MetasAhorro_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION
            ON UPDATE NO ACTION,
        CONSTRAINT CK_MetasAhorro_Objetivo CHECK (MontoObjetivo > 0),
        CONSTRAINT CK_MetasAhorro_Actual  CHECK (MontoActual >= 0)
    );
END;
GO


/* ----------------------------------------------------------------------------
   5. INDICES DE RENDIMIENTO
   ----------------------------------------------------------------------------
   Optimizan las consultas mas frecuentes de la aplicacion:
     - Listar transacciones de un usuario por fecha (dashboard, filtros)
     - Agrupar gastos por categoria (graficas)
     - Listar metas de ahorro de un usuario
---------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Transacciones_UsuarioId_Fecha' AND object_id = OBJECT_ID(N'dbo.Transacciones'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Transacciones_UsuarioId_Fecha
        ON dbo.Transacciones (UsuarioId ASC, Fecha DESC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Transacciones_CategoriaId' AND object_id = OBJECT_ID(N'dbo.Transacciones'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Transacciones_CategoriaId
        ON dbo.Transacciones (CategoriaId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MetasAhorro_UsuarioId' AND object_id = OBJECT_ID(N'dbo.MetasAhorro'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_MetasAhorro_UsuarioId
        ON dbo.MetasAhorro (UsuarioId ASC);
END;
GO


/* ----------------------------------------------------------------------------
   6. DATOS INICIALES: CATEGORIAS POR DEFECTO
   ----------------------------------------------------------------------------
   Categorias base con las que arranca la aplicacion.
   Tipo: 'I' = INGRESO | 'G' = GASTO. Idempotente: solo inserta si la tabla
   esta vacia.
---------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM dbo.Categorias)
BEGIN
    INSERT INTO dbo.Categorias (Nombre, Tipo, Icono, Color) VALUES
        -- Ingresos
        (N'Sueldo',         'I', N'sueldo',     '#10B981'),
        (N'Freelance',      'I', N'freelance',  '#14B8A6'),
        (N'Inversiones',    'I', N'inversiones','#06B6D4'),
        (N'Otros ingresos', 'I', N'otros',      '#8B5CF6'),
        -- Gastos
        (N'Alimentacion',   'G', N'comida',     '#F59E0B'),
        (N'Transporte',     'G', N'transporte', '#3B82F6'),
        (N'Vivienda',       'G', N'casa',       '#6366F1'),
        (N'Servicios',      'G', N'servicios',  '#0EA5E9'),
        (N'Ocio',           'G', N'ocio',       '#EC4899'),
        (N'Salud',          'G', N'salud',      '#EF4444'),
        (N'Educacion',      'G', N'educacion',  '#84CC16'),
        (N'Otros gastos',   'G', N'otros',      '#6B7280');
END;
GO


/* ============================================================================
   VERIFICACION RAPIDA: descomentar para probar el esquema en SSMS
---------------------------------------------------------------------------- */
-- SELECT name, type_desc FROM sys.tables WHERE name IN ('Usuarios','Categorias','Transacciones','MetasAhorro');
-- SELECT * FROM dbo.Categorias ORDER BY Tipo, Nombre;