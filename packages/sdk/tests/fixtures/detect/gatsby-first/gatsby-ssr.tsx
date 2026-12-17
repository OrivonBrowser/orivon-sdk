import { hostname } from 'node:os'

export const onRenderBody = () => hostname()
