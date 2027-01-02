import { join } from 'node:path';
import * as vscode from 'vscode';

export type Row = { root: string; name: string; status: string; warn: boolean; env: string[] };
type Node = Row | vscode.TreeItem;

// 왼쪽 Movelop. 창. 저장을 켜지 않았으면 비어 있고 package.json의 안내와 버튼이 보인다
export class StatusView implements vscode.TreeDataProvider<Node> {
  private rows: Row[] = [];
  private changed = new vscode.EventEmitter<void>();
  onDidChangeTreeData = this.changed.event;

  show(rows: Row[]) {
    this.rows = rows;
    this.changed.fire();
  }

  getTreeItem(node: Node) {
    if (node instanceof vscode.TreeItem) return node;
    const item = new vscode.TreeItem(node.name, vscode.TreeItemCollapsibleState.Expanded);
    item.id = node.root;
    return item;
  }

  getChildren(node?: Node): Node[] {
    if (!node) return this.rows;
    if (node instanceof vscode.TreeItem) return [];
    const status = new vscode.TreeItem(node.status);
    status.iconPath = new vscode.ThemeIcon(node.warn ? 'warning' : 'check');
    status.tooltip = '지금 백업하기';
    status.command = { command: 'movelop.now', title: '지금 백업' };
    const env = node.env.map((path) => {
      const item = new vscode.TreeItem(path);
      const uri = vscode.Uri.file(join(node.root, path));
      item.iconPath = new vscode.ThemeIcon('key');
      item.command = { command: 'vscode.open', title: '열기', arguments: [uri] };
      return item;
    });
    return [status, ...env];
  }
}
