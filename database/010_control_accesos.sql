/* Control de accesos. Ejecutar en la base ControlFinanzas. Se puede ejecutar mas de una vez.
   - Usuarios.Estado: P pendiente, A aceptado, R rechazado, B bloqueado. Las cuentas que ya existen quedan aceptadas;
     las nuevas nacen pendientes hasta que un administrador las acepte.
   - Usuarios.Rol: A administrador, U usuario.
   - Usuarios.Bloqueados: modulos que se le quitaron, separados por comas.
   - Accesos: quien ingreso, cuando, con que equipo, IP y, si lo permitio, desde donde. */
IF COL_LENGTH(N'dbo.Usuarios', N'Estado') IS NULL
BEGIN
    ALTER TABLE dbo.Usuarios ADD
        Estado CHAR(1) NOT NULL CONSTRAINT DF_Usuarios_Estado DEFAULT ('A') WITH VALUES,
        Rol CHAR(1) NOT NULL CONSTRAINT DF_Usuarios_Rol DEFAULT ('U') WITH VALUES,
        Bloqueados NVARCHAR(200) NULL;
    ALTER TABLE dbo.Usuarios DROP CONSTRAINT DF_Usuarios_Estado;
    EXEC (N'ALTER TABLE dbo.Usuarios ADD CONSTRAINT DF_Usuarios_Estado DEFAULT (''P'') FOR Estado;');
END;
GO
IF OBJECT_ID(N'dbo.CK_Usuarios_Acceso', N'C') IS NULL
    ALTER TABLE dbo.Usuarios ADD CONSTRAINT CK_Usuarios_Acceso CHECK (Estado IN ('P', 'A', 'R', 'B') AND Rol IN ('A', 'U'));
GO
IF OBJECT_ID(N'dbo.Accesos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Accesos
    (
        Id         INT IDENTITY(1,1) NOT NULL,
        UsuarioId  INT           NOT NULL,
        Fecha      DATETIME2(0)  NOT NULL CONSTRAINT DF_Accesos_Fecha DEFAULT (SYSUTCDATETIME()), -- UTC
        Resultado  VARCHAR(10)   NOT NULL, -- INGRESO, SOLICITUD, CLAVE (incorrecta) o NEGADO
        Metodo     CHAR(1)       NOT NULL, -- C contrasena, G Google
        Ip         VARCHAR(45)   NULL,
        Navegador  NVARCHAR(300) NULL,
        Latitud    DECIMAL(9,6)  NULL,
        Longitud   DECIMAL(9,6)  NULL,
        PrecisionM INT           NULL,
        SinUbicacion VARCHAR(15) NULL, -- por que no hay punto
        CerradaEn  DATETIME2(0)  NULL,
        CONSTRAINT PK_Accesos PRIMARY KEY CLUSTERED (Id),
        CONSTRAINT FK_Accesos_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE
    );
    CREATE INDEX IX_Accesos_Usuario ON dbo.Accesos (UsuarioId, Fecha DESC);
END;
GO
/* ADMINISTRADOR: si aun no hay ninguno, sera la cuenta con este correo.
   Vacio = la cuenta mas antigua. Revise el resultado que sale al final. */
DECLARE @Correo NVARCHAR(255) = N'';
IF NOT EXISTS (SELECT 1 FROM dbo.Usuarios WHERE Rol = 'A')
    UPDATE dbo.Usuarios SET Rol = 'A', Estado = 'A'
    WHERE Id = (SELECT MIN(Id) FROM dbo.Usuarios WHERE @Correo = N'' OR Email = @Correo);
SELECT Nombre, Email AS [Administrador] FROM dbo.Usuarios WHERE Rol = 'A';
GO
