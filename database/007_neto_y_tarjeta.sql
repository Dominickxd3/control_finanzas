/* Sueldo neto y pago con tarjeta. Ejecutar en la base ControlFinanzas, despues de 002 y 005.
   No modifica los datos existentes. Se puede ejecutar mas de una vez.
   - Usuarios.Descuentos: lista en JSON [{"Nombre":"AFP","Monto":221}] que se resta de IngresoMensual.
   - Usuarios.IngresoMes / MesIngreso: lo recibido de verdad en un solo mes (AAAA-MM).
   - Transacciones.TarjetaId: tarjeta con la que se pago; si se elimina la tarjeta, el movimiento queda. */
IF COL_LENGTH(N'dbo.Usuarios', N'Descuentos') IS NULL
    ALTER TABLE dbo.Usuarios ADD Descuentos NVARCHAR(2000) NULL;
GO
IF COL_LENGTH(N'dbo.Usuarios', N'IngresoMes') IS NULL
    ALTER TABLE dbo.Usuarios ADD
        IngresoMes DECIMAL(12, 2) NULL
        CONSTRAINT CK_Usuarios_IngresoMes CHECK (IngresoMes > 0);
GO
IF COL_LENGTH(N'dbo.Usuarios', N'MesIngreso') IS NULL
    ALTER TABLE dbo.Usuarios ADD MesIngreso CHAR(7) NULL;
GO
IF COL_LENGTH(N'dbo.Transacciones', N'TarjetaId') IS NULL
    ALTER TABLE dbo.Transacciones ADD
        TarjetaId INT NULL
        CONSTRAINT FK_Transacciones_Tarjetas FOREIGN KEY REFERENCES dbo.Tarjetas (Id) ON DELETE SET NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Transacciones_TarjetaId' AND object_id = OBJECT_ID(N'dbo.Transacciones'))
    CREATE INDEX IX_Transacciones_TarjetaId ON dbo.Transacciones (TarjetaId);
GO
