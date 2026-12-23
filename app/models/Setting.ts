import { Model } from '@tylix/orm'

export class Setting extends Model {
  static table = 'settings'
  static fillable: string[] = ['name', 'value']
}
