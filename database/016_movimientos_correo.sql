/* Avisos del banco leidos por correo. Ejecutar en la base ControlFinanzas, despues de 015.
   Solo crea una tabla vacia: no modifica tarjetas ni gastos. Se puede ejecutar mas de una vez.
   Cada fila es de un solo usuario. Tipo: S saco del Wardadito, G guardo en el Wardadito, T pago una tarjeta, C compra.
   Una compra crea ademas su gasto: TransaccionId dice cual es. Queda en NULL mientras no se conozca la tarjeta.
   MensajeId identifica el correo, para no anotarlo dos veces; no se guarda su contenido. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.MovimientosCorreo', N'U') IS NULL
    CREATE TABLE dbo.MovimientosCorreo
    (
        Id        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MovimientosCorreo PRIMARY KEY CLUSTERED,
        UsuarioId INT            NOT NULL,
        MensajeId CHAR(64)       NOT NULL,
        Tipo      CHAR(1)        NOT NULL CONSTRAINT CK_MovimientosCorreo_Tipo CHECK (Tipo IN ('S', 'G', 'T', 'C')),
        Fecha     CHAR(10)       NOT NULL CONSTRAINT CK_MovimientosCorreo_Fecha CHECK (Fecha LIKE '[2][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
        Monto     DECIMAL(18, 2) NOT NULL CONSTRAINT CK_MovimientosCorreo_Monto CHECK (Monto > 0),
        Cuenta    VARCHAR(4)     NULL,
        Tarjeta   VARCHAR(4)     NULL,
        Detalle   NVARCHAR(100)  NULL,
        TransaccionId INT        NULL, -- sin llave foranea: si borra el gasto, el correo no debe crearlo otra vez
        CONSTRAINT UQ_MovimientosCorreo_Mensaje UNIQUE (UsuarioId, MensajeId),
        CONSTRAINT FK_MovimientosCorreo_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.MovimientosCorreo', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS AvisosDelBanco;
GO
