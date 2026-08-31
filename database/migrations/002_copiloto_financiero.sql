/* ============================================================================
   CONTROL FINANZAS - MIGRACIÓN 002: "COPILOTO FINANCIERO"
   ----------------------------------------------------------------------------
   Migración ADITIVA y NO DESTRUCTIVA sobre el esquema de database/schema.sql.
   Añade las tablas necesarias para que el sistema deje de asumir "ingreso
   mensual" y soporte ingresos/gastos con periodicidad, presupuestos, aportes a
   metas y ahorro objetivo. NO modifica tablas existentes => compatibilidad
   total hacia atrás con los datos ya registrados.

   Idempotente: cada tabla/index se crea solo si no existe (IF OBJECT_ID IS NULL).

   Convenciones (idénticas al schema base):
   - Esquema dbo, PK identidad, dinero en DECIMAL(18,2), fechas DATETIME2/DATE.
   - FKs con ON DELETE/UPDATE NO ACTION (nunca borrado en cascada).
   ============================================================================ */


/* ----------------------------------------------------------------------------
   1. CUENTAS / BILLETERAS (prepara §23: efectivo, banco, tarjeta, billetera)
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Cuentas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Cuentas
    (
        Id           INT IDENTITY(1,1) NOT NULL,
        UsuarioId    INT               NOT NULL,
        Nombre       NVARCHAR(100)     NOT NULL,                 -- p.ej. "BCP", "Yape"
        Tipo         NVARCHAR(20)      NOT NULL,                 -- EFECTIVO|BANCO|TARJETA|BILLETERA
        SaldoInicial DECIMAL(18,2)     NOT NULL
            CONSTRAINT DF_Cuentas_SaldoInicial DEFAULT (0),
        Moneda       CHAR(3)           NOT NULL
            CONSTRAINT DF_Cuentas_Moneda DEFAULT ('PEN'),
        Activo       BIT               NOT NULL
            CONSTRAINT DF_Cuentas_Activo DEFAULT (1),
        FechaCreacion DATETIME2(0)     NOT NULL
            CONSTRAINT DF_Cuentas_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_Cuentas PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_Cuentas_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_Cuentas_Tipo CHECK (Tipo IN ('EFECTIVO','BANCO','TARJETA','BILLETERA')),
        CONSTRAINT CK_Cuentas_SaldoInicial CHECK (SaldoInicial >= 0)
    );
END;
GO


/* ----------------------------------------------------------------------------
   2. FUENTES DE INGRESO (con periodicidad) -> "no asumir sueldo mensual"
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.FuentesIngreso', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FuentesIngreso
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        UsuarioId     INT               NOT NULL,
        Nombre        NVARCHAR(100)     NOT NULL,                 -- p.ej. "Sueldo", "Pago diario"
        Monto         DECIMAL(18,2)     NOT NULL
            CONSTRAINT DF_FuentesIngreso_Monto DEFAULT (0),      -- 0 = variable/irregular
        Periodicidad  NVARCHAR(20)      NOT NULL,                 -- DIARIO|SEMANAL|QUINCENAL|MENSUAL|ANUAL|UNICO|IRREGULAR
        EsFijo        BIT               NOT NULL
            CONSTRAINT DF_FuentesIngreso_EsFijo DEFAULT (1),     -- 1=fijo, 0=variable
        TipoIngreso   NVARCHAR(50)      NULL,                     -- p.ej. "Sueldo", "Freelance"
        FechaInicio   DATE              NOT NULL,                 -- primer cobro (ancla)
        FechaFin      DATE              NULL,                     -- NULL = sin término
        DiaMes        TINYINT           NULL,                     -- día del mes (1..31) para MENSUAL/QUINCENAL
        Notas         NVARCHAR(255)     NULL,
        Activo        BIT               NOT NULL
            CONSTRAINT DF_FuentesIngreso_Activo DEFAULT (1),
        FechaCreacion DATETIME2(0)      NOT NULL
            CONSTRAINT DF_FuentesIngreso_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_FuentesIngreso PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_FuentesIngreso_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_FuentesIngreso_Monto CHECK (Monto >= 0),
        CONSTRAINT CK_FuentesIngreso_Periodicidad
            CHECK (Periodicidad IN ('DIARIO','SEMANAL','QUINCENAL','MENSUAL','ANUAL','UNICO','IRREGULAR')),
        CONSTRAINT CK_FuentesIngreso_DiaMes CHECK (DiaMes IS NULL OR (DiaMes BETWEEN 1 AND 31))
    );
END;
GO


/* ----------------------------------------------------------------------------
   3. GASTOS RECURRENTES (obligaciones futuras, no transacciones reales)
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.GastosRecurrentes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.GastosRecurrentes
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        UsuarioId     INT               NOT NULL,
        CategoriaId   INT               NULL,                     -- NULL = sin categoría
        Nombre        NVARCHAR(100)     NOT NULL,                 -- p.ej. "Alquiler", "Internet"
        Monto         DECIMAL(18,2)     NOT NULL,
        Periodicidad  NVARCHAR(20)      NOT NULL,
        FechaInicio   DATE              NOT NULL,
        FechaFin      DATE              NULL,
        DiaMes        TINYINT           NULL,
        Activo        BIT               NOT NULL
            CONSTRAINT DF_GastosRecurrentes_Activo DEFAULT (1),
        FechaCreacion DATETIME2(0)      NOT NULL
            CONSTRAINT DF_GastosRecurrentes_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_GastosRecurrentes PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_GastosRecurrentes_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT FK_GastosRecurrentes_Categorias
            FOREIGN KEY (CategoriaId) REFERENCES dbo.Categorias (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_GastosRecurrentes_Monto CHECK (Monto > 0),
        CONSTRAINT CK_GastosRecurrentes_Periodicidad
            CHECK (Periodicidad IN ('DIARIO','SEMANAL','QUINCENAL','MENSUAL','ANUAL','UNICO','IRREGULAR')),
        CONSTRAINT CK_GastosRecurrentes_DiaMes CHECK (DiaMes IS NULL OR (DiaMes BETWEEN 1 AND 31))
    );
END;
GO


/* ----------------------------------------------------------------------------
   4. PRESUPUESTOS (por período; opcionalmente por categoría)
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.Presupuestos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Presupuestos
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        UsuarioId     INT               NOT NULL,
        CategoriaId   INT               NULL,                     -- NULL = presupuesto global
        Periodicidad  NVARCHAR(20)      NOT NULL,
        Monto         DECIMAL(18,2)     NOT NULL,
        FechaInicio   DATE              NOT NULL,
        Activo        BIT               NOT NULL
            CONSTRAINT DF_Presupuestos_Activo DEFAULT (1),
        FechaCreacion DATETIME2(0)      NOT NULL
            CONSTRAINT DF_Presupuestos_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_Presupuestos PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_Presupuestos_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT FK_Presupuestos_Categorias
            FOREIGN KEY (CategoriaId) REFERENCES dbo.Categorias (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_Presupuestos_Monto CHECK (Monto > 0),
        CONSTRAINT CK_Presupuestos_Periodicidad
            CHECK (Periodicidad IN ('DIARIO','SEMANAL','QUINCENAL','MENSUAL','ANUAL'))
    );
END;
GO


/* ----------------------------------------------------------------------------
   5. APORTES A METAS (histórico de contribuciones a MetasAhorro)
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.AportesMeta', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AportesMeta
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        MetaId        INT               NOT NULL,
        UsuarioId     INT               NOT NULL,
        Monto         DECIMAL(18,2)     NOT NULL,
        Fecha         DATETIME2(0)      NOT NULL
            CONSTRAINT DF_AportesMeta_Fecha DEFAULT (GETDATE()),
        Notas         NVARCHAR(255)     NULL,

        CONSTRAINT PK_AportesMeta PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_AportesMeta_MetasAhorro
            FOREIGN KEY (MetaId) REFERENCES dbo.MetasAhorro (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT FK_AportesMeta_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_AportesMeta_Monto CHECK (Monto > 0)
    );
END;
GO


/* ----------------------------------------------------------------------------
   6. CONFIGURACIÓN DE AHORRO OBJETIVO (monto + periodicidad por usuario)
   ---------------------------------------------------------------------------- */
IF OBJECT_ID(N'dbo.ConfiguracionAhorro', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ConfiguracionAhorro
    (
        Id            INT IDENTITY(1,1) NOT NULL,
        UsuarioId     INT               NOT NULL,
        Monto         DECIMAL(18,2)     NOT NULL,
        Periodicidad  NVARCHAR(20)      NOT NULL,
        Activo        BIT               NOT NULL
            CONSTRAINT DF_ConfiguracionAhorro_Activo DEFAULT (1),
        FechaCreacion DATETIME2(0)      NOT NULL
            CONSTRAINT DF_ConfiguracionAhorro_FechaCreacion DEFAULT (GETDATE()),

        CONSTRAINT PK_ConfiguracionAhorro PRIMARY KEY CLUSTERED (Id ASC),
        CONSTRAINT FK_ConfiguracionAhorro_Usuarios
            FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id)
            ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT CK_ConfiguracionAhorro_Monto CHECK (Monto > 0),
        CONSTRAINT CK_ConfiguracionAhorro_Periodicidad
            CHECK (Periodicidad IN ('DIARIO','SEMANAL','QUINCENAL','MENSUAL','ANUAL'))
    );
END;
GO


/* ----------------------------------------------------------------------------
   7. ÍNDICES DE RENDIMIENTO sobre las consultas más frecuentes
   ---------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_FuentesIngreso_UsuarioId' AND object_id = OBJECT_ID(N'dbo.FuentesIngreso'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_FuentesIngreso_UsuarioId ON dbo.FuentesIngreso (UsuarioId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_GastosRecurrentes_UsuarioId' AND object_id = OBJECT_ID(N'dbo.GastosRecurrentes'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_GastosRecurrentes_UsuarioId ON dbo.GastosRecurrentes (UsuarioId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Presupuestos_UsuarioId' AND object_id = OBJECT_ID(N'dbo.Presupuestos'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Presupuestos_UsuarioId ON dbo.Presupuestos (UsuarioId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AportesMeta_MetaId' AND object_id = OBJECT_ID(N'dbo.AportesMeta'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_AportesMeta_MetaId ON dbo.AportesMeta (MetaId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ConfiguracionAhorro_UsuarioId' AND object_id = OBJECT_ID(N'dbo.ConfiguracionAhorro'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_ConfiguracionAhorro_UsuarioId ON dbo.ConfiguracionAhorro (UsuarioId ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Cuentas_UsuarioId' AND object_id = OBJECT_ID(N'dbo.Cuentas'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Cuentas_UsuarioId ON dbo.Cuentas (UsuarioId ASC);
END;
GO


/* ============================================================================
   VERIFICACIÓN RÁPIDA (descomentar en SSMS para validar)
   -------------------------------------------------------------------------- */
-- SELECT name FROM sys.tables WHERE name IN
--   ('Cuentas','FuentesIngreso','GastosRecurrentes','Presupuestos','AportesMeta','ConfiguracionAhorro')
-- ORDER BY name;