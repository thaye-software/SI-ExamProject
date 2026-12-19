/** Reads a setting from the environment: from .env on your machine, from compose.yaml in Docker. */
export function requiredEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`${name} is not set. Copy .env.example to .env`);
    }
    return value;
}
