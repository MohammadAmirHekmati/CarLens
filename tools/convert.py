"""Export the SIVD MobileNetV2 x1 checkpoint to an Android LiteRT graph."""
import sys
from pathlib import Path

import flatbuffers
import numpy as np
from ai_edge_litert import schema_py_generated as schema


def record(kind, **kwargs):
    obj = kind()
    for name, value in kwargs.items():
        assert hasattr(obj, name), name
        setattr(obj, name, value)
    return obj


def export(weights, size, path):
    graph = record(schema.SubGraphT, tensors=[], operators=[], inputs=[0], name='SIVD')
    model = record(schema.ModelT, version=3, operatorCodes=[], subgraphs=[graph],
                   buffers=[schema.BufferT()])

    def tensor(name, shape, data=None):
        index = 0
        dtype = schema.TensorType.FLOAT32
        if data is not None:
            index = len(model.buffers)
            if data.dtype == np.int32:
                dtype = schema.TensorType.INT32
            model.buffers.append(record(schema.BufferT, data=np.frombuffer(data.tobytes(), np.uint8)))
        graph.tensors.append(record(schema.TensorT, name=name, shape=list(shape),
                                    type=dtype, buffer=index, hasRank=True))
        return len(graph.tensors) - 1

    def constant(name, value):
        return tensor(name, value.shape, value)

    def op(code, inputs, name, shape, options):
        output = tensor(name, shape)
        kind = getattr(schema.BuiltinOperator, code)
        index = len(model.operatorCodes)
        model.operatorCodes.append(record(schema.OperatorCodeT, builtinCode=kind,
                                          deprecatedBuiltinCode=kind))
        option_type = getattr(schema.BuiltinOptions, type(options).__name__[:-1])
        graph.operators.append(record(schema.OperatorT, opcodeIndex=index, inputs=inputs,
                                      outputs=[output], builtinOptionsType=option_type,
                                      builtinOptions=options))
        return output

    def conv(x, name, stride=1, linear=False, depthwise=False):
        bn = name + ('.1.' if linear else '.bn.')
        kernel = weights[name + ('.0.weight' if linear else '.conv.weight')]
        scale = weights[bn+'weight'] / np.sqrt(weights[bn+'running_var'] + 1e-5)
        bias = weights[bn+'bias'] - weights[bn+'running_mean'] * scale
        kernel = kernel * scale[:, None, None, None]
        kernel = kernel.transpose((1, 2, 3, 0) if depthwise else (0, 2, 3, 1))
        _, height, width, channels = graph.tensors[x].shape
        # Strided PyTorch convolutions pad symmetrically, unlike TF SAME.
        if stride == 2:
            pads = np.array([[0,0],[1,1],[1,1],[0,0]], np.int32)
            x = op('PAD', [x, constant(name+'.pad', pads)], name+'.padded',
                   [1, height+2, width+2, channels], schema.PadOptionsT())
        options = schema.DepthwiseConv2DOptionsT() if depthwise else schema.Conv2DOptionsT()
        if depthwise:
            options.depthMultiplier = 1
        options.strideW = options.strideH = stride
        options.padding = schema.Padding.VALID if stride == 2 else schema.Padding.SAME
        if not linear:
            options.fusedActivationFunction = schema.ActivationFunctionType.RELU6
        return op('DEPTHWISE_CONV_2D' if depthwise else 'CONV_2D',
                  [x, constant(name+'.w', kernel), constant(name+'.b', bias)], name,
                  [1, height//stride, width//stride, len(bias)], options)

    x = conv(tensor('rgb', [1, size, size, 3]), 'conv1', 2)
    for layer, count in enumerate([1,2,3,4,3,3,1], 2):
        for block in range(count):
            name = f'conv{layer}.{block}'
            skip = x
            x = conv(x, name+'.conv1')
            stride = 2 if block == 0 and layer in (3,4,5,7) else 1
            x = conv(x, name+'.dwconv2', stride, depthwise=True)
            x = conv(x, name+'.conv3', linear=True)
            if block:
                x = op('ADD', [skip, x], name, graph.tensors[x].shape, schema.AddOptionsT())
    x = conv(x, 'conv9')
    x = op('MEAN', [x, constant('axes', np.array([1,2],np.int32))],
           'embedding', [1,1280], schema.ReducerOptionsT())
    y = op('FULLY_CONNECTED', [x, constant('w', weights['classifier.weight']),
                               constant('b', weights['classifier.bias'])],
           'logits', [1,29], schema.FullyConnectedOptionsT())
    graph.outputs = [y, x]
    builder = flatbuffers.Builder(1024)
    builder.Finish(model.Pack(builder), b'TFL3')
    Path(path).write_bytes(builder.Output())


if __name__ == '__main__':
    import torch
    state = torch.load(sys.argv[1], weights_only=True, map_location='cpu')
    export({k: v.numpy() for k,v in state.items()}, 224, sys.argv[2])

