/**
 * PageItem and Group tool definitions
 */
const itemTargetSchemaProperties = {
    itemId: {
        type: 'integer',
        description: 'InDesign ID of the item, as returned by list_page_items or by the tool that created it. Stable when items move; works on any page and inside groups. Takes precedence over pageIndex and itemIndex.',
    },
    pageIndex: {
        type: 'integer',
        description: 'Page index, 0-based over the whole document. Used with itemIndex when itemId is not given.',
        default: 0,
    },
    itemIndex: {
        type: 'integer',
        description: 'Index of the item in list_page_items for that page (includes items in groups). Changes when items are added or moved: prefer itemId.',
    },
};

export const pageItemGroupToolDefinitions = [
    // PageItem Management Tools
    {
        name: 'get_page_item_info',
        description: 'Get detailed information about a specific page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
            },
            required: []
        }
    },
    {
        name: 'select_page_item',
        description: 'Select a specific page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
                existingSelection: {
                    type: 'string',
                    enum: ['REPLACE_WITH', 'ADD_TO', 'REMOVE_FROM'],
                    description: 'How to handle existing selection',
                    default: 'REPLACE_WITH'
                }
            },
            required: []
        }
    },
    {
        name: 'move_page_item',
        description: 'Move a page item to a new position',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
                x: {
                    type: 'number',
                    description: "X of the top-left corner in mm, from the left edge of the item's page"
                },
                y: {
                    type: 'number',
                    description: "Y of the top-left corner in mm, from the top edge of the item's page"
                }
            },
            required: ['x', 'y']
        }
    },
    {
        name: 'resize_page_item',
        description: 'Resize a page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
                width: {
                    type: 'number',
                    description: 'New width in mm'
                },
                height: {
                    type: 'number',
                    description: 'New height in mm'
                },
                anchorPoint: {
                    type: 'string',
                    enum: ['CENTER_ANCHOR', 'TOP_LEFT_ANCHOR', 'TOP_CENTER_ANCHOR', 'TOP_RIGHT_ANCHOR', 'LEFT_CENTER_ANCHOR', 'RIGHT_CENTER_ANCHOR', 'BOTTOM_LEFT_ANCHOR', 'BOTTOM_CENTER_ANCHOR', 'BOTTOM_RIGHT_ANCHOR'],
                    description: 'Anchor point for resizing',
                    default: 'CENTER_ANCHOR'
                }
            },
            required: ['width', 'height']
        }
    },
    {
        name: 'set_page_item_properties',
        description: 'Set properties of a page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
                fillColor: {
                    type: 'string',
                    description: 'Fill color: swatch name or "#RRGGBB"'
                },
                strokeColor: {
                    type: 'string',
                    description: 'Stroke color: swatch name or "#RRGGBB", or "None" to remove the stroke'
                },
                strokeWeight: {
                    type: ['number', 'string'],
                    description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt"). On an item without a stroke, give strokeColor too: a weight alone would make InDesign add its default stroke colour.'
                },
                visible: {
                    type: 'boolean',
                    description: 'Whether the item is visible'
                },
                locked: {
                    type: 'boolean',
                    description: 'Whether the item is locked'
                },
                layerName: {
                    type: 'string',
                    description: 'Move the item to this layer (not possible for an item inside a group: move the group)'
                }
            },
            required: []
        }
    },
    {
        name: 'duplicate_page_item',
        description: 'Duplicate a page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
                x: {
                    type: 'number',
                    description: "X of the copy's top-left corner in mm, from the left edge of the original's page"
                },
                y: {
                    type: 'number',
                    description: "Y of the copy's top-left corner in mm, from the top edge of the original's page"
                }
            },
            required: ['x', 'y']
        }
    },
    {
        name: 'delete_page_item',
        description: 'Delete a page item',
        inputSchema: {
            type: 'object',
            properties: {
                ...itemTargetSchemaProperties,
            },
            required: []
        }
    },
    {
        name: 'list_page_items',
        description: 'List all page items on a page, including items inside groups and frames, with their itemId, type, parent and bounds in mm from the top-left of their page',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Page index, 0-based over the whole document (not the printed page number)',
                    default: 0
                }
            },
            required: []
        }
    },

    // Group Management Tools
    {
        name: 'create_group',
        description: 'Create a group from currently selected items',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page where the group will be created'
                }
            },
            required: ['pageIndex']
        }
    },
    {
        name: 'create_group_from_items',
        description: 'Create a group from specific page items by their indices',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the items'
                },
                itemIndices: {
                    type: 'array',
                    items: {
                        type: 'integer'
                    },
                    description: 'Array of item indices to group together',
                    minItems: 2
                }
            },
            required: ['pageIndex', 'itemIndices']
        }
    },
    {
        name: 'ungroup',
        description: 'Ungroup a group, releasing all its items',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the group'
                },
                groupIndex: {
                    type: 'integer',
                    description: 'Index of the group to ungroup'
                }
            },
            required: ['pageIndex', 'groupIndex']
        }
    },
    {
        name: 'get_group_info',
        description: 'Get detailed information about a group',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the group'
                },
                groupIndex: {
                    type: 'integer',
                    description: 'Index of the group to get info for'
                }
            },
            required: ['pageIndex', 'groupIndex']
        }
    },
    {
        name: 'add_item_to_group',
        description: 'Add a page item to an existing group',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the group and item'
                },
                groupIndex: {
                    type: 'integer',
                    description: 'Index of the group to add the item to'
                },
                itemIndex: {
                    type: 'integer',
                    description: 'Index of the page item to add to the group'
                }
            },
            required: ['pageIndex', 'groupIndex', 'itemIndex']
        }
    },
    {
        name: 'remove_item_from_group',
        description: 'Remove a page item from a group',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the group'
                },
                groupIndex: {
                    type: 'integer',
                    description: 'Index of the group to remove the item from'
                },
                itemIndex: {
                    type: 'integer',
                    description: 'Index of the item within the group to remove'
                }
            },
            required: ['pageIndex', 'groupIndex', 'itemIndex']
        }
    },
    {
        name: 'list_groups',
        description: 'List all groups on a specific page',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page to list groups from'
                }
            },
            required: ['pageIndex']
        }
    },
    {
        name: 'set_group_properties',
        description: 'Set properties of a group',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: {
                    type: 'integer',
                    description: 'Index of the page containing the group'
                },
                groupIndex: {
                    type: 'integer',
                    description: 'Index of the group to modify'
                },
                visible: {
                    type: 'boolean',
                    description: 'Whether the group is visible'
                },
                locked: {
                    type: 'boolean',
                    description: 'Whether the group is locked'
                },
                name: {
                    type: 'string',
                    description: 'Name for the group'
                }
            },
            required: ['pageIndex', 'groupIndex']
        }
    }
]; 