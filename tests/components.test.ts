import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render } from '@tylix/cli/testing'

// render() compiles a component (or a page) as tylix dev does and runs it
// in jsdom: click, type and read the DOM. API calls are answered by the
// test: render(file, { api: { 'GET /api/posts': [...] } }).

test('the footer links to the account pages only when there are accounts', async () => {
  const view = await render('app/pages/components/SiteFooter.tyx', { props: { showPosts: false, showAccount: true } })
  assert.ok(view.find('a[href="/register"]'))
  await view.setProps({ showAccount: false })
  assert.equal(view.find('a[href="/register"]'), null)
})
