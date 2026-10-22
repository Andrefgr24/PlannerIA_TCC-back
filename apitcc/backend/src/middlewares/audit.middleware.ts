import { pool } from '../config/database'
import { AuthenticatedRequest } from './auth.middleware'

export async function logAuditoria(
  usuarioId: number | null,
  acao: string,
  tabelaAfetada: string,
  registroId: number,
  detalhes: Record<string, any> = {},
  ipOrigem: string = '127.0.0.1'
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO auditoria_logs (usuario_id, acao, tabela_afetada, registro_id, detalhes_json, ip_origem)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        usuarioId,
        acao,
        tabelaAfetada,
        registroId,
        JSON.stringify(detalhes),
        ipOrigem
      ]
    )
  } catch (err: any) {
    console.error('⚠️ Falha ao registrar log de auditoria LGPD:', err.message)
  }
}
