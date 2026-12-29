/* Boletas de gratificacion y CTS. Ejecutar en la base ControlFinanzas, despues de 012.
   Crea una tabla aparte y dos categorias de ingreso: no modifica las boletas ni los movimientos que ya tiene.
   Se puede ejecutar mas de una vez. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.BoletasExtra', N'U') IS NULL
    CREATE TABLE dbo.BoletasExtra
    (
        UsuarioId     INT            NOT NULL,
        Mes           CHAR(7)        NOT NULL,   -- AAAA-MM
        Tipo          CHAR(1)        NOT NULL,   -- G: gratificacion, C: CTS
        Ingresos      DECIMAL(12, 2) NOT NULL,
        Descuentos    NVARCHAR(2000) NOT NULL,   -- [{"Nombre":"Renta de quinta","Monto":50}]
        TransaccionId INT            NULL,       -- ingreso que registro; si se elimina, la boleta se conserva
        CONSTRAINT PK_BoletasExtra PRIMARY KEY CLUSTERED (UsuarioId, Mes, Tipo),
        -- Sin borrado en cascada: una cuenta con boletas no se puede eliminar
        CONSTRAINT FK_BoletasExtra_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id),
        CONSTRAINT FK_BoletasExtra_Transacciones FOREIGN KEY (TransaccionId) REFERENCES dbo.Transacciones (Id) ON DELETE SET NULL,
        CONSTRAINT CK_BoletasExtra_Mes CHECK (Mes LIKE '20[0-9][0-9]-[01][0-9]'),
        CONSTRAINT CK_BoletasExtra_Tipo CHECK (Tipo IN ('G', 'C')),
        CONSTRAINT CK_BoletasExtra_Ingresos CHECK (Ingresos > 0)
    );
GO
INSERT INTO dbo.Categorias (Nombre, Tipo, Icono, Color)
SELECT n.Nombre, 'I', n.Icono, n.Color
FROM (VALUES (N'Gratificacion', N'gratificacion', N'#F59E0B'), (N'CTS', N'cts', N'#6366F1')) AS n (Nombre, Icono, Color)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Categorias AS c WHERE c.Nombre = n.Nombre AND c.Tipo = 'I');
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.BoletasExtra', N'U') IS NOT NULL
             AND (SELECT COUNT(*) FROM dbo.Categorias WHERE Tipo = 'I' AND Nombre IN (N'Gratificacion', N'CTS')) = 2
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS GratificacionYCts;
GO
