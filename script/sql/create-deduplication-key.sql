-- Keys sent by clients in the Deduplication-Key header (see
-- DeduplicationKeyMiddleware): one row per accepted key, unique per owner. Only
-- the SHA-256 of the key is stored. Additive and re-runnable. Run it in the
-- application database before enabling the middleware: without the table every
-- request that carries the header is refused with 503.

IF OBJECT_ID('dbo.tb_deduplication_key', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.tb_deduplication_key (
        deduplication_key_id BIGINT IDENTITY(1,1) NOT NULL,
        owner_id             VARCHAR(64)          NOT NULL,
        key_hash             CHAR(64)             NOT NULL,
        route                VARCHAR(120)         NOT NULL,
        created_at           DATETIME2(3)         NOT NULL
            CONSTRAINT DF_tb_deduplication_key_created DEFAULT (GETDATE()),
        CONSTRAINT PK_tb_deduplication_key PRIMARY KEY (deduplication_key_id),
        CONSTRAINT UQ_tb_deduplication_key_owner_key UNIQUE (owner_id, key_hash)
    );
END;
