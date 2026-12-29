/* Plan mensual del usuario: cuanto recibe y cuanto quiere gastar como maximo (ambos opcionales).
   Ejecutar en la base ControlFinanzas. No modifica los usuarios existentes. Se puede ejecutar mas de una vez. */
IF COL_LENGTH(N'dbo.Usuarios', N'IngresoMensual') IS NULL
    ALTER TABLE dbo.Usuarios ADD
        IngresoMensual DECIMAL(12, 2) NULL
        CONSTRAINT CK_Usuarios_IngresoMensual CHECK (IngresoMensual > 0);
GO
IF COL_LENGTH(N'dbo.Usuarios', N'GastoMensual') IS NULL
    ALTER TABLE dbo.Usuarios ADD
        GastoMensual DECIMAL(12, 2) NULL
        CONSTRAINT CK_Usuarios_GastoMensual CHECK (GastoMensual > 0);
GO
