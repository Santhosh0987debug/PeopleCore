import { hash, verify, type Options } from '@node-rs/argon2';

/**
 * OWASP-aligned Argon2id parameters: 19 MiB memory, two iterations, one lane.
 * The hash string embeds these parameters, so future increases remain
 * backwards compatible with existing credentials.
 */
const argon2Options: Options = {
  // Argon2id. Numeric literal avoids ambient const-enum access, which is
  // incompatible with verbatimModuleSyntax.
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

/**
 * A valid Argon2id hash for a random throwaway password. Verifying against it
 * when an email is unknown keeps failed-login timing closer to a real account
 * without ever revealing whether the account exists.
 */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$hpygsIKUdjT67UHPNtCrCA$qGu06oUhdjyrLaFKZQClZQPiyaDi2gNmMFTz/omTXvM';

export interface PasswordHasher {
  hash: (password: string) => Promise<string>;
  verify: (passwordHash: string, password: string) => Promise<boolean>;
}

export function createArgon2PasswordHasher(): PasswordHasher {
  return {
    async hash(password) {
      return hash(password, argon2Options);
    },
    async verify(passwordHash, password) {
      try {
        return await verify(passwordHash, password);
      } catch {
        // A malformed stored hash must behave like an invalid credential, not
        // like a server error.
        return false;
      }
    },
  };
}

export async function verifyDummyPassword(
  passwordHasher: PasswordHasher,
  password: string,
): Promise<void> {
  await passwordHasher.verify(DUMMY_PASSWORD_HASH, password);
}
