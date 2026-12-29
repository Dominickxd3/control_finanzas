/* Une cada boleta con el ingreso que crea en Transacciones. Ejecutar en ControlFinanzas, despues de 008.
   No modifica los datos existentes. Se puede ejecutar mas de una vez.
   Si se elimina el ingreso, la boleta se conserva. */
IF COL_LENGTH(N'dbo.Boletas', N'TransaccionId') IS NULL
    ALTER TABLE dbo.Boletas ADD
        TransaccionId INT NULL
        CONSTRAINT FK_Boletas_Transacciones FOREIGN KEY REFERENCES dbo.Transacciones (Id) ON DELETE SET NULL;
GO
