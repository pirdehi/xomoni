'use client';
// The brand book's block editor (#543): each kind of block edited with Fluent UI's own fields and buttons, never
// contenteditable or HTML, so nothing typed is ever parsed as markup and the site's Trusted Types policy is never
// asked (ADR-0014). A heading and a paragraph are text fields; a list's items, a pairs block's rows and a swatches
// block's colours can be added, removed and moved; a quote has its words and who said them. Each field shows the
// blocks' own rule when it is broken (empty, too long, HTML, a colour that isn't #RRGGBB), and a section's blocks can
// be added, moved and deleted within the contract's limits.
import {
  Button,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Textarea,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { Add16Regular, ArrowDown16Regular, ArrowUp16Regular, Delete16Regular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';
import { type Block, type BlockType, type BookSection, HEX_COLOUR } from '../domain/blocks';
import {
  BLOCKS_FULL,
  BLOCK_NAMES,
  BLOCK_TYPES,
  type BlockProblems,
  ITEMS_FULL,
  NEW_SWATCH_HEX,
  blockProblems,
  canAddBlock,
  canAddItem,
  canRemoveItem,
  insertAt,
  moveItem,
  newBlock,
  removeAt,
  replaceAt,
  titleProblem,
  withQuoteBy,
} from '../domain/book-editor';

const useStyles = makeStyles({
  block: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
  },
  blockHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
  },
  blockName: { ...typographyStyles.body1Strong, margin: 0 },
  tools: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalXS },
  entry: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  grow: { flexGrow: 1, flexBasis: '200px', minWidth: 0 },
  hex: { flexBasis: '130px', flexGrow: 0, minWidth: 0 },
  chip: {
    flexShrink: 0,
    width: '32px',
    height: '32px',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  limit: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
});

/** A field's error from the block's problems at `path`, as Fluent's `Field` shows it. */
function errorAt(problems: BlockProblems, path: string): { validationMessage?: string; validationState?: 'error' } {
  const message = problems[path];
  return message ? { validationMessage: message, validationState: 'error' } : {};
}

/** Move up, move down and remove, for an entry or a block, each named for what it acts on. */
function Tools({
  what,
  index,
  count,
  onMove,
  onRemove,
  canRemove = true,
}: {
  what: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  canRemove?: boolean;
}) {
  const own = useStyles();
  return (
    <div className={own.tools}>
      <Button
        size="small"
        appearance="subtle"
        icon={<ArrowUp16Regular />}
        aria-label={`Move ${what} up`}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      />
      <Button
        size="small"
        appearance="subtle"
        icon={<ArrowDown16Regular />}
        aria-label={`Move ${what} down`}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      />
      <Button
        size="small"
        appearance="subtle"
        icon={<Delete16Regular />}
        aria-label={`Delete ${what}`}
        disabled={!canRemove}
        onClick={onRemove}
      />
    </div>
  );
}

/** *Add …* for a list, pairs or swatches block, or the limit's message once it is full. */
function AddEntry({ items, label, onAdd }: { items: readonly unknown[]; label: string; onAdd: () => void }) {
  const own = useStyles();
  return (
    <div className={own.stack}>
      <div>
        <Button size="small" icon={<Add16Regular />} disabled={!canAddItem(items)} onClick={onAdd}>
          {label}
        </Button>
      </div>
      {!canAddItem(items) && <p className={own.limit}>{ITEMS_FULL}</p>}
    </div>
  );
}

/** The fields of one block, by its kind; `onChange` gets the block as changed. */
function BlockFields({
  block,
  problems,
  onChange,
}: {
  block: Block;
  problems: BlockProblems;
  onChange: (block: Block) => void;
}) {
  const own = useStyles();
  switch (block.type) {
    case 'heading':
      return (
        <Field label="Heading" {...errorAt(problems, 'text')}>
          <Input
            value={block.text}
            dir="auto"
            onChange={(_, data) => onChange({ type: 'heading', text: data.value })}
          />
        </Field>
      );
    case 'paragraph':
      return (
        <Field label="Paragraph" {...errorAt(problems, 'text')}>
          <Textarea
            value={block.text}
            dir="auto"
            resize="vertical"
            rows={4}
            onChange={(_, data) => onChange({ type: 'paragraph', text: data.value })}
          />
        </Field>
      );
    case 'quote':
      return (
        <div className={own.stack}>
          <Field label="Quote" {...errorAt(problems, 'text')}>
            <Textarea
              value={block.text}
              dir="auto"
              resize="vertical"
              rows={2}
              onChange={(_, data) => onChange(withQuoteBy({ type: 'quote', text: data.value }, block.by ?? ''))}
            />
          </Field>
          <Field label="Said by (optional)" {...errorAt(problems, 'by')}>
            <Input value={block.by ?? ''} dir="auto" onChange={(_, data) => onChange(withQuoteBy(block, data.value))} />
          </Field>
        </div>
      );
    case 'list':
      return (
        <div className={own.stack}>
          {block.items.map((item, i) => (
            <div key={i} className={own.entry}>
              <Field className={own.grow} label={`Item ${String(i + 1)}`} {...errorAt(problems, `items.${String(i)}`)}>
                <Input
                  value={item}
                  dir="auto"
                  onChange={(_, data) => onChange({ type: 'list', items: replaceAt(block.items, i, data.value) })}
                />
              </Field>
              <Tools
                what={`item ${String(i + 1)}`}
                index={i}
                count={block.items.length}
                canRemove={canRemoveItem(block.items)}
                onMove={(to) => onChange({ type: 'list', items: moveItem(block.items, i, to) })}
                onRemove={() => onChange({ type: 'list', items: removeAt(block.items, i) })}
              />
            </div>
          ))}
          <AddEntry
            items={block.items}
            label="Add an item"
            onAdd={() => onChange({ type: 'list', items: [...block.items, ''] })}
          />
        </div>
      );
    case 'pairs':
      return (
        <div className={own.stack}>
          {block.items.map((pair, i) => {
            const n = String(i + 1);
            return (
              <div key={i} className={own.entry}>
                <Field className={own.grow} label={`Label ${n}`} {...errorAt(problems, `items.${String(i)}.label`)}>
                  <Input
                    value={pair.label}
                    dir="auto"
                    onChange={(_, data) =>
                      onChange({ type: 'pairs', items: replaceAt(block.items, i, { ...pair, label: data.value }) })
                    }
                  />
                </Field>
                <Field className={own.grow} label={`Value ${n}`} {...errorAt(problems, `items.${String(i)}.value`)}>
                  <Input
                    value={pair.value}
                    dir="auto"
                    onChange={(_, data) =>
                      onChange({ type: 'pairs', items: replaceAt(block.items, i, { ...pair, value: data.value }) })
                    }
                  />
                </Field>
                <Tools
                  what={`row ${n}`}
                  index={i}
                  count={block.items.length}
                  canRemove={canRemoveItem(block.items)}
                  onMove={(to) => onChange({ type: 'pairs', items: moveItem(block.items, i, to) })}
                  onRemove={() => onChange({ type: 'pairs', items: removeAt(block.items, i) })}
                />
              </div>
            );
          })}
          <AddEntry
            items={block.items}
            label="Add a row"
            onAdd={() => onChange({ type: 'pairs', items: [...block.items, { label: '', value: '' }] })}
          />
        </div>
      );
    case 'swatches':
      return (
        <div className={own.stack}>
          {block.items.map((swatch, i) => {
            const n = String(i + 1);
            return (
              <div key={i} className={own.entry}>
                {/* The colour reaches a style only once it is #RRGGBB. */}
                <span
                  className={own.chip}
                  style={HEX_COLOUR.test(swatch.hex) ? { backgroundColor: swatch.hex } : undefined}
                  aria-hidden
                />
                <Field
                  className={own.grow}
                  label={`Colour name ${n}`}
                  {...errorAt(problems, `items.${String(i)}.name`)}
                >
                  <Input
                    value={swatch.name}
                    dir="auto"
                    onChange={(_, data) =>
                      onChange({ type: 'swatches', items: replaceAt(block.items, i, { ...swatch, name: data.value }) })
                    }
                  />
                </Field>
                <Field
                  className={own.hex}
                  label={`Colour ${n} (#RRGGBB)`}
                  {...errorAt(problems, `items.${String(i)}.hex`)}
                >
                  <Input
                    value={swatch.hex}
                    dir="ltr"
                    spellCheck={false}
                    onChange={(_, data) =>
                      onChange({ type: 'swatches', items: replaceAt(block.items, i, { ...swatch, hex: data.value }) })
                    }
                  />
                </Field>
                <Tools
                  what={`colour ${n}`}
                  index={i}
                  count={block.items.length}
                  canRemove={canRemoveItem(block.items)}
                  onMove={(to) => onChange({ type: 'swatches', items: moveItem(block.items, i, to) })}
                  onRemove={() => onChange({ type: 'swatches', items: removeAt(block.items, i) })}
                />
              </div>
            );
          })}
          <AddEntry
            items={block.items}
            label="Add a colour"
            onAdd={() => onChange({ type: 'swatches', items: [...block.items, { name: '', hex: NEW_SWATCH_HEX }] })}
          />
        </div>
      );
  }
}

/** One block: its kind and place, its tools, and its fields with their problems. */
export function BlockEditor({
  block,
  index,
  count,
  onChange,
  onMove,
  onDelete,
}: {
  block: Block;
  index: number;
  count: number;
  onChange: (block: Block) => void;
  onMove: (to: number) => void;
  onDelete: () => void;
}) {
  const own = useStyles();
  const name = `Block ${String(index + 1)}: ${BLOCK_NAMES[block.type]}`;
  const problems = blockProblems(block);
  return (
    <div role="group" aria-label={name} className={own.block}>
      <div className={own.blockHead}>
        <p className={own.blockName}>{name}</p>
        <Tools what={`block ${String(index + 1)}`} index={index} count={count} onMove={onMove} onRemove={onDelete} />
      </div>
      <BlockFields block={block} problems={problems} onChange={onChange} />
      {problems.items && <p className={own.limit}>{problems.items}</p>}
    </div>
  );
}

/** *Add a block* with the six kinds to choose from, or the limit's message once the section is full. */
function AddBlock({ blocks, onAdd }: { blocks: readonly Block[]; onAdd: (type: BlockType) => void }) {
  const own = useStyles();
  if (!canAddBlock(blocks)) return <p className={own.limit}>{BLOCKS_FULL}</p>;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button icon={<Add16Regular />}>Add a block</Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {BLOCK_TYPES.map((type) => (
            <MenuItem key={type} onClick={() => onAdd(type)}>
              {BLOCK_NAMES[type]}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/** One section: its title, each of its blocks with their tools, and *Add a block*; `children` go after the title. */
export function SectionEditor({
  section,
  onChange,
  children,
}: {
  section: BookSection;
  onChange: (section: BookSection) => void;
  children?: ReactNode;
}) {
  const own = useStyles();
  const problem = titleProblem(section.title);
  const blocks = section.blocks;
  const set = (next: Block[]) => onChange({ ...section, blocks: next });
  return (
    <div className={own.stack}>
      <Field
        label="Section title"
        {...(problem ? { validationMessage: problem, validationState: 'error' as const } : {})}
      >
        <Input value={section.title} dir="auto" onChange={(_, data) => onChange({ ...section, title: data.value })} />
      </Field>
      {children}
      {blocks.length === 0 && <p className={own.limit}>This section has no blocks. Add one below.</p>}
      {blocks.map((block, i) => (
        <BlockEditor
          // The blocks have no ids of their own: their place keys them, and a move re-draws the two it swaps.
          key={i}
          block={block}
          index={i}
          count={blocks.length}
          onChange={(next) => set(replaceAt(blocks, i, next))}
          onMove={(to) => set(moveItem(blocks, i, to))}
          onDelete={() => set(removeAt(blocks, i))}
        />
      ))}
      <AddBlock blocks={blocks} onAdd={(type) => set(insertAt(blocks, blocks.length, newBlock(type)))} />
    </div>
  );
}
