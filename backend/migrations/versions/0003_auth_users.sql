CREATE TABLE user_accounts (
    id UUID NOT NULL,
    email VARCHAR(320) NOT NULL,
    role VARCHAR NOT NULL,
    password_hash VARCHAR NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_user_accounts_email UNIQUE (email),
    CONSTRAINT ck_user_accounts_role CHECK (role IN ('citizen','rescue','leader','admin'))
);
