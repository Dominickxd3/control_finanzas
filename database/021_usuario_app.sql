/* Usuario propio de la app, para dejar de entrar como "sa". Ejecutar con "sa" en SQL Server Management Studio.
   Solo puede leer y guardar datos de ControlFinanzas: no ve otras bases ni cambia tablas o usuarios.
   No modifica sus movimientos. Se puede ejecutar mas de una vez; tambien sirve para cambiarle la contrasena.

   1. Escriba una contrasena larga entre las comillas de @Clave. NO guarde este archivo con ella escrita.
   2. Ejecute y espere "Listo".
   3. En el .env: DB_USER=finanzasdon_app y DB_PASSWORD=(esa contrasena). Reinicie el servicio. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
USE ControlFinanzas;

DECLARE @Clave NVARCHAR(128) = N'';

IF LEN(@Clave) < 16
    THROW 50001, 'Escriba en @Clave una contrasena de 16 caracteres o mas.', 1;

DECLARE @Valor NVARCHAR(300) = N'N''' + REPLACE(@Clave, N'''', N'''''') + N'''';
DECLARE @Sql NVARCHAR(MAX) = CASE WHEN SUSER_ID(N'finanzasdon_app') IS NULL
    THEN N'CREATE LOGIN finanzasdon_app WITH PASSWORD = ' + @Valor + N', DEFAULT_DATABASE = ControlFinanzas, CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;'
    ELSE N'ALTER LOGIN finanzasdon_app WITH PASSWORD = ' + @Valor + N';' END;
EXEC sys.sp_executesql @Sql;

IF USER_ID(N'finanzasdon_app') IS NULL
    CREATE USER finanzasdon_app FOR LOGIN finanzasdon_app;
ELSE
    ALTER USER finanzasdon_app WITH LOGIN = finanzasdon_app; -- si la base se restauro en otro servidor

ALTER ROLE db_datareader ADD MEMBER finanzasdon_app;
ALTER ROLE db_datawriter ADD MEMBER finanzasdon_app;

/* Debe decir "Listo" */
SELECT CASE WHEN IS_ROLEMEMBER(N'db_datareader', N'finanzasdon_app') = 1
             AND IS_ROLEMEMBER(N'db_datawriter', N'finanzasdon_app') = 1
             AND IS_SRVROLEMEMBER(N'sysadmin', N'finanzasdon_app') = 0
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS UsuarioApp;
GO
