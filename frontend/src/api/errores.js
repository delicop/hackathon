// Error con el formato del contrato: { error: { codigo, mensaje } }.
export class ErrorApi extends Error {
  constructor(codigo, mensaje) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.codigo = codigo
  }
}
