<?php
declare(strict_types=1);
require_once __DIR__.'/postgres.php';

final class DatabaseSessionHandler implements SessionHandlerInterface, SessionUpdateTimestampHandlerInterface {
    private ?PDO $pdo = null;
    private ?string $locked = null;
    private const TTL = 28800;

    public function open(string $path, string $name): bool {
        $this->pdo = databaseConnect();
        return true;
    }
    private function key(string $id): string { return hash('sha256',$id); }
    private function unlock(): void {
        if ($this->pdo && $this->locked !== null) {
            $q = $this->pdo->prepare('select pg_advisory_unlock(hashtextextended(cast(:id as text), 1))');
            $q->execute(['id'=>$this->locked]);
            $this->locked = null;
        }
    }
    private function lock(string $id): string {
        $key = $this->key($id);
        if ($this->locked !== $key) {
            $this->unlock();
            $q = $this->pdo->prepare('select pg_advisory_lock(hashtextextended(cast(:id as text), 1))');
            $q->execute(['id'=>$key]);
            $this->locked = $key;
        }
        return $key;
    }
    public function close(): bool {
        $this->unlock();
        $this->pdo = null;
        return true;
    }
    public function read(string $id): string|false {
        $key=$this->lock($id);
        $q=$this->pdo->prepare('select data from ess_private.sessions where id=:id and expires_at>now()');
        $q->execute(['id'=>$key]);
        $data=$q->fetchColumn();
        return $data === false ? '' : base64_decode($data,true);
    }
    public function write(string $id, string $data): bool {
        $key=$this->lock($id);
        $q=$this->pdo->prepare("insert into ess_private.sessions(id,data,expires_at) values(:id,:data,now()+interval '8 hours') on conflict(id) do update set data=excluded.data,expires_at=excluded.expires_at");
        return $q->execute(['id'=>$key,'data'=>base64_encode($data)]);
    }
    public function destroy(string $id): bool {
        $key=$this->lock($id);
        $q=$this->pdo->prepare('delete from ess_private.sessions where id=:id');
        $ok=$q->execute(['id'=>$key]);
        $this->unlock();
        return $ok;
    }
    public function gc(int $max_lifetime): int|false {
        return $this->pdo->exec('delete from ess_private.sessions where expires_at <= now()');
    }
    public function validateId(string $id): bool {
        $q=$this->pdo->prepare('select 1 from ess_private.sessions where id=:id and expires_at>now()');
        $q->execute(['id'=>$this->key($id)]);
        return $q->fetchColumn() !== false;
    }
    public function updateTimestamp(string $id, string $data): bool {
        return $this->write($id,$data);
    }
}
function startAppSession(): void {
    requireCloudConfiguration();
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    ini_set('session.gc_maxlifetime','28800');
    ini_set('session.gc_probability','1');
    ini_set('session.gc_divisor','100');
    if (cloudMode()) session_set_save_handler(new DatabaseSessionHandler(), true);
    session_set_cookie_params([
        'httponly'=>true, 'secure'=>appProduction() || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off'),
        'samesite'=>'Lax', 'path'=>'/'
    ]);
    if (!session_start()) throw new RuntimeException('Session tidak tersedia.');
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

// The original per-cookie counter remains in the API. Add a persistent
// per-NIK throttle so clearing a cookie does not reset all limits.
function cloudLoginAllowed(string $nik): bool {
    if (!cloudMode()) return true;
    $pdo=databaseConnect();
    $key=hash('sha256',strtolower($nik));
    $q=$pdo->prepare("insert into ess_private.login_limits(key,attempts,window_until)
        values(:key,1,now()+interval '5 minutes')
        on conflict(key) do update set
          attempts=case when ess_private.login_limits.window_until<=now() then 1 else least(ess_private.login_limits.attempts+1,1000) end,
          window_until=case when ess_private.login_limits.window_until<=now() then now()+interval '5 minutes' else ess_private.login_limits.window_until end
        returning attempts");
    $q->execute(['key'=>$key]);
    $attempts=(int)$q->fetchColumn();
    if (random_int(1,100)===1) $pdo->exec('delete from ess_private.login_limits where window_until<=now()');
    return $attempts<=10;
}
